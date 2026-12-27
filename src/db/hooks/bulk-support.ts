import {
  BULK_SKIP_ORDER,
  type BulkWriteSkip,
  type BulkWriteSkipReason,
  type Entry,
  selectionKeyOf,
  type UtcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import type { BulkEditRow, BulkEditToken } from '../repositories/bulk-statements';
import { getSelectionRows, type SelectionRow } from '../repositories/selection-rows';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { useReadThenWrite } from './read-then-write';

export type { BulkWriteSkip, BulkWriteSkipReason };

/** A plan's skips plus the `changed` count, in the same order the skip lines use. */
export function withChanged(skipped: readonly BulkWriteSkip[], changed: number): BulkWriteSkip[] {
  const counts = new Map<BulkWriteSkipReason, number>(skipped.map((s) => [s.reason, s.count]));
  if (changed > 0) counts.set('changed', changed);
  return BULK_SKIP_ORDER.flatMap((reason) => {
    const count = counts.get(reason) ?? 0;
    return count > 0 ? [{ reason, count }] : [];
  });
}

export function selectionKeys(rows: readonly SelectionRow[]): string[] {
  return [...new Set(rows.map((row) => selectionKeyOf(row.entry)))];
}

/** The dialog's rows, each replaced by its write-time version when the row still exists. */
export function mixRows(dialog: readonly SelectionRow[], fresh: readonly SelectionRow[]): Entry[] {
  const now = new Map(fresh.map((row) => [row.entry.id, row.entry]));
  return dialog.map((row) => now.get(row.entry.id) ?? row.entry);
}

/**
 * Of the rows an action would write, keeps those still as the dialog read them and counts the
 * rest as `changed`: a different stamp, or gone (02 §4.4.10, D17). `eligible` comes from
 * `mixRows`, so a row that is gone still holds its dialog-time stamp and `fresh` tells it apart.
 */
export function splitChanged(
  eligible: readonly Entry[],
  dialog: readonly SelectionRow[],
  fresh: readonly SelectionRow[],
): { unchanged: Entry[]; changed: number } {
  const stamps = new Map(dialog.map((row) => [row.entry.id, row.entry.updatedAt]));
  const alive = new Set(fresh.map((row) => row.entry.id));
  const unchanged = eligible.filter(
    (entry) => alive.has(entry.id) && stamps.get(entry.id) === entry.updatedAt,
  );
  return { unchanged, changed: eligible.length - unchanged.length };
}

/** How many selection rows the Entries make: a Transfer's halves are one row. */
export function rowCount(entries: readonly Entry[]): number {
  return new Set(entries.map(selectionKeyOf)).size;
}

/**
 * Reads the selection again and keeps the Entries still as the dialog read them; `changed` counts
 * the selection rows that are not (a Transfer once).
 */
export async function readUnchanged(
  client: ReadClient,
  rows: readonly SelectionRow[],
): Promise<{ unchanged: Entry[]; changed: number }> {
  const fresh = await getSelectionRows(client, selectionKeys(rows));
  const eligible = mixRows(rows, fresh);
  const { unchanged } = splitChanged(eligible, rows, fresh);
  const kept = new Set(unchanged);
  return { unchanged, changed: rowCount(eligible.filter((entry) => !kept.has(entry))) };
}

/** What a "Remove from this Budget or Goal" writes, from the rows still as the dialog read them. */
interface BulkRemovePlan<Extra> {
  readonly statements: Statement[];
  readonly written: readonly BulkEditRow[];
  /** The plan's own skips; `changed` is added. */
  readonly skipped: readonly BulkWriteSkip[];
  readonly extra: Extra;
}

export interface BulkRemoveResult {
  /** Hand to `useUndoBulkEdit`; null when nothing was written. */
  readonly token: BulkEditToken | null;
  /** Selection rows written: a Transfer counts once though both halves are (one rule for Budget and Goal). */
  readonly removed: number;
  readonly skipped: readonly BulkWriteSkip[];
}

/** One "Remove from" over a selection: reads the rows fresh, plans on the unchanged ones, writes in one batch. */
export function useBulkRemove<
  Input extends { readonly rows: readonly SelectionRow[] },
  Extra extends object,
>(
  plan: (unchanged: Entry[], input: Input, now: UtcMillis) => BulkRemovePlan<Extra>,
): UseMutationResult<BulkRemoveResult & Extra, DbError, Input> {
  return useReadThenWrite<Input, BulkRemoveResult & Extra>(async (client, input, now) => {
    const { unchanged, changed } = await readUnchanged(client, input.rows);
    const { statements, written, skipped, extra } = plan(unchanged, input, now);
    const actionId = newId();
    const writtenIds = new Set<string>(written.map((row) => row.id));
    return {
      key: saveKeys.bulk(actionId),
      statements,
      result: {
        token: written.length === 0 ? null : { actionId, rows: [...written] },
        removed: rowCount(unchanged.filter((entry) => writtenIds.has(entry.id))),
        skipped: withChanged(skipped, changed),
        ...extra,
      },
    };
  }, BIN_REFRESH);
}

/** What a "Remove from" dialog hands over: the rows it held and the Budget or Goal id under `K`. */
export type BulkRemoveInput<K extends string> = { readonly rows: readonly SelectionRow[] } & Record<
  K,
  string
>;
