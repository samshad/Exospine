import {
  type BackupData,
  type BackupTableName,
  canonicalizeBackupData,
  type MergeResult,
  rowKey,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { rowKeySql } from '../repositories/marker-statements';
import {
  clearAutoMarks,
  failIfChangedSince,
  isChangedSinceError,
  type MergeBase,
  PAUSE_RECORDING,
  RESUME_RECORDING,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { DELETE_ORDER, INSERT_ORDER, insertRowStatement } from '../snapshot/restore-statements';
import type { Database } from '../startup/start-database';

export interface MergeWrite {
  readonly plan: Pick<MergeResult, 'upserts' | 'settings' | 'markers' | 'deletes'>;
  /** `readMergeBase` as it was before the data of the plan was read. */
  readonly base: MergeBase;
  /** The data of the Device files the plan was made with. */
  readonly incoming: readonly BackupData[];
  /** Those files as Drive lists them, so that they are not read again. */
  readonly seen: readonly { readonly id: string; readonly revision: string }[];
  /** Written in the same transaction, after all else. */
  readonly also?: readonly Statement[];
}

/** `stale`: `base` no longer holds (a save or a Clear), so plan again. `failed`: not written. */
export type MergeOutcome = 'written' | 'stale' | 'failed';

const keySql = (table: BackupTableName): string => {
  if (table === 'synced_settings') return 'key';
  return table === 'budget_category_limits' ? rowKeySql(table) : 'id';
};

/**
 * What no incoming file holds is this Device's own decision (a kept item, a Combine, a currency
 * rule): the triggers record it, as they would a save.
 */
const recorded = (statement: Statement, own: boolean): readonly Statement[] =>
  own ? [RESUME_RECORDING, statement, PAUSE_RECORDING] : [statement];

function rowStatements({ plan, incoming }: MergeWrite): Statement[] {
  const rows: BackupData = {
    ...plan.upserts,
    synced_settings: plan.settings,
    delete_markers: plan.markers,
  };
  const held = new Set<string>();
  const marked = new Set<string>();
  for (const data of incoming) {
    for (const table of INSERT_ORDER) {
      for (const row of data[table]) held.add(`${table}\n${canonicalizeBackupData(row)}`);
    }
    for (const marker of data.delete_markers) marked.add(`${marker.table_name}\n${marker.row_id}`);
  }
  const remove = (table: BackupTableName, key: string, own: boolean) =>
    recorded({ sql: `DELETE FROM ${table} WHERE ${keySql(table)} = ?`, params: [key] }, own);
  return [
    ...DELETE_ORDER.flatMap((table) =>
      (plan.deletes[table] ?? []).flatMap((key) =>
        remove(table, key, !marked.has(`${table}\n${key}`)),
      ),
    ),
    // `code` is UNIQUE and a row can take the code of another that changes it: all go first.
    ...rows.custom_currencies.flatMap((row) =>
      remove('custom_currencies', rowKey('custom_currencies', row), false),
    ),
    ...INSERT_ORDER.flatMap((table) =>
      rows[table].flatMap((row) =>
        recorded(
          insertRowStatement(table, row, 'INSERT OR REPLACE'),
          !held.has(`${table}\n${canonicalizeBackupData(row)}`),
        ),
      ),
    ),
  ];
}

function mergeStatements(merge: MergeWrite): Statement[] {
  const { plan, incoming, seen } = merge;
  const written = [...plan.upserts.entries.map((row) => row.id), ...(plan.deletes.entries ?? [])];
  const touched = written.map((id) => [id, null] as const);
  // Another Device knows the rows it holds as they are here; an older version leaves the mark.
  const known = incoming.flatMap((data) =>
    data.entries.map((row) => [row.id, row.updated_at] as const),
  );
  return [
    failIfChangedSince(merge.base),
    PAUSE_RECORDING,
    // Before the writes for the items as they were, after them for the items as they are.
    clearAutoMarks(touched),
    ...rowStatements(merge),
    RESUME_RECORDING,
    clearAutoMarks([...touched, ...known]),
    ...seen.map((file) => setSyncStateStatement(`seen:${file.id}`, file.revision)),
    ...(merge.also ?? []),
  ];
}

/**
 * Writes a merge whole or not at all. It is tried once: a failed merge is planned anew, never sent
 * again with old rows. The caller refreshes the queries after `written`.
 */
export async function writeMerge(
  { tracker }: Pick<Database, 'tracker'>,
  merge: MergeWrite,
): Promise<MergeOutcome> {
  try {
    await saveThroughTracker(tracker, saveKeys.syncMerge, mergeStatements(merge));
    return 'written';
  } catch (error) {
    return isChangedSinceError(error) ? 'stale' : 'failed';
  }
}
