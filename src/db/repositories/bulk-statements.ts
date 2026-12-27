import {
  deleteMarker,
  type Entry,
  type EntryId,
  nextStamp,
  type RemoveFromBudgetPlan,
  type RemoveFromGoalPlan,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { asRead } from './loan-guards';
import { insertMarkerWhenStatement } from './marker-statements';
import { GOAL_LINK_UNFIT } from './recently-deleted-goal-statements';
import { SET_STAMP } from './sql-fragment';

/** The columns a bulk edit can change (02 §4.4.10): Direction, amounts and dates never move. */
export type BulkEditField =
  | 'category_id'
  | 'subcategory_id'
  | 'account_id'
  | 'book_id'
  | 'manual_budget_id'
  | 'excluded_budget_ids'
  | 'goal_id';
export type BulkFieldPatch = Partial<Record<BulkEditField, string | null>>;

/** One row a bulk edit wrote: the stamp it wrote and the values it replaced. */
export interface BulkEditRow {
  readonly id: EntryId;
  readonly stamp: UtcMillis;
  readonly old: BulkFieldPatch;
}

/** What Undo needs to put a bulk edit back. */
export interface BulkEditToken {
  readonly actionId: string;
  readonly rows: readonly BulkEditRow[];
}

const FIELDS: readonly BulkEditField[] = [
  'category_id',
  'subcategory_id',
  'account_id',
  'book_id',
  'manual_budget_id',
  'excluded_budget_ids',
  'goal_id',
];

function currentValue(entry: Entry, field: BulkEditField): string | null {
  switch (field) {
    case 'category_id':
      return entry.categoryId;
    case 'subcategory_id':
      return entry.subcategoryId;
    case 'account_id':
      return entry.accountId;
    case 'book_id':
      return entry.bookId;
    case 'manual_budget_id':
      return entry.manualBudgetId;
    case 'excluded_budget_ids':
      return JSON.stringify(entry.excludedBudgetIds);
    case 'goal_id':
      return entry.goalId;
  }
}

function setClause(patch: BulkFieldPatch): { fields: BulkEditField[]; sql: string } {
  const fields = FIELDS.filter((field) => field in patch);
  return { fields, sql: fields.map((field) => `${field} = ?`).join(', ') };
}

/** The guarded write a bulk edit and its Undo both send: `patch` into its fields, only while the row still carries `stamp`. */
function guardedFieldUpdate(
  id: EntryId,
  patch: BulkFieldPatch,
  stamp: UtcMillis,
  now: UtcMillis,
): Statement {
  const { fields, sql } = setClause(patch);
  return {
    sql: `UPDATE entries SET ${sql}, ${SET_STAMP}
        WHERE id = ? AND ? = updated_at`,
    params: [...fields.map((field) => patch[field] ?? null), now, id, stamp],
  };
}

/**
 * One UPDATE per row, writing only the fields that differ from the row's value and stamping
 * `MAX(now, updated_at + 1)`. The guard (the stamp read, compared as `? = updated_at`) is a race guard only: the hook
 * has already skipped and counted changed rows. A row that already holds the values writes nothing.
 */
export function bulkFieldStatements(
  rows: readonly Entry[],
  patch: BulkFieldPatch,
  now: UtcMillis,
): { statements: Statement[]; written: BulkEditRow[] } {
  const statements: Statement[] = [];
  const written: BulkEditRow[] = [];
  for (const row of rows) {
    const differing = Object.fromEntries(
      FIELDS.filter((field) => field in patch && patch[field] !== currentValue(row, field)).map(
        (field) => [field, patch[field] ?? null],
      ),
    ) as BulkFieldPatch;
    const { fields } = setClause(differing);
    if (fields.length === 0) continue;
    const stamp = nextStamp(now, row.updatedAt);
    statements.push(guardedFieldUpdate(row.id, differing, row.updatedAt, now));
    written.push({
      id: row.id,
      stamp,
      old: Object.fromEntries(fields.map((field) => [field, currentValue(row, field)])),
    });
  }
  return { statements, written };
}

/** Clears a Goal link an Undo put back that no longer fits, only on the row that Undo wrote. */
const dropUndoneGoalLinkStatement = (id: EntryId, stamp: UtcMillis): Statement => ({
  sql: `UPDATE entries SET goal_id = NULL WHERE id = ? AND ? = updated_at AND ${GOAL_LINK_UNFIT}`,
  params: [id, stamp],
});

/**
 * Old values back, stamped newer, only on rows still carrying the stamp the edit wrote (02 §4.4.12).
 * A Goal link comes back only while it still fits.
 */
export function undoBulkStatements(token: BulkEditToken, now: UtcMillis): Statement[] {
  return token.rows.flatMap((row) => {
    const undo = guardedFieldUpdate(row.id, row.old, row.stamp, now);
    if (row.old.goal_id == null) return [undo];
    return [undo, dropUndoneGoalLinkStatement(row.id, nextStamp(now, row.stamp))];
  });
}

/**
 * "Remove from this budget" (story 94): a Manual link is cleared, an Automatic one adds the Budget
 * to `excluded_budget_ids`. Same guarded write and token as a bulk edit, so `undoBulkStatements`
 * puts `manual_budget_id` and `excluded_budget_ids` back.
 */
export function removeFromBudgetStatements(
  plan: RemoveFromBudgetPlan,
  budgetId: string,
  now: UtcMillis,
): { statements: Statement[]; written: BulkEditRow[] } {
  const parts = [
    bulkFieldStatements(plan.clearLink, { manual_budget_id: null }, now),
    ...plan.exclude.map((row) =>
      bulkFieldStatements(
        [row],
        { excluded_budget_ids: JSON.stringify([...row.excludedBudgetIds, budgetId]) },
        now,
      ),
    ),
  ];
  return {
    statements: parts.flatMap((part) => part.statements),
    written: parts.flatMap((part) => part.written),
  };
}

/** "Remove from this goal" (story 28, ADR 0019): the link is cleared; `undoBulkStatements` puts `goal_id` back. */
export function removeFromGoalStatements(
  plan: RemoveFromGoalPlan,
  now: UtcMillis,
): { statements: Statement[]; written: BulkEditRow[] } {
  return bulkFieldStatements(plan.clearLink, { goal_id: null }, now);
}

/** One copy a bulk Copy wrote, with the stamp it was written under. */
export interface BulkCopyRow {
  readonly id: EntryId;
  readonly stamp: UtcMillis;
}

export interface BulkCopyToken {
  readonly actionId: string;
  readonly copies: readonly BulkCopyRow[];
}

/** Deletes one Entry only while it still carries `stamp`; a row changed since is left alone. */
export const deleteStampedEntryStatement = (id: string, stamp: number): Statement => ({
  sql: 'DELETE FROM entries WHERE id = ? AND ? = updated_at',
  params: [id, stamp],
});

/** The Delete Marker of one Undo of a bulk copy for one copy; its id does not depend on `now`. */
const copyMarker = (token: BulkCopyToken, copy: BulkCopyRow, now: UtcMillis) =>
  deleteMarker(token.actionId, { table: 'entries', id: copy.id, updatedAt: copy.stamp }, now);

/**
 * Removes a copy, with its Delete Marker (D4), only while it still carries its written stamp. The
 * marker goes first, because it reads the live row; a copy changed since gets none.
 */
export function undoCopyStatements(
  token: BulkCopyToken,
  unchanged: ReadonlySet<string>,
  now: UtcMillis,
): Statement[] {
  return token.copies
    .filter((copy) => unchanged.has(copy.id))
    .flatMap((copy): Statement[] => [
      insertMarkerWhenStatement(
        copyMarker(token, copy, now),
        asRead([{ id: copy.id, updatedAt: copy.stamp }]),
      ),
      deleteStampedEntryStatement(copy.id, copy.stamp),
    ]);
}

/** After that write: how many copies it removed, by its own markers. */
export async function countUndoneCopies(client: ReadClient, token: BulkCopyToken): Promise<number> {
  const ids = token.copies.map((copy) => copyMarker(token, copy, copy.stamp).id);
  const rows = await client.query<{ n: number }>(
    'SELECT COUNT(*) AS n FROM json_each(?) k CROSS JOIN delete_markers m ON m.id = k.value',
    [JSON.stringify(ids)],
  );
  return rows[0]?.n ?? 0;
}
