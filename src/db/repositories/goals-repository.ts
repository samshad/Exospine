import {
  type AccountId,
  type CategoryId,
  type Entry,
  ENTRY_KINDS,
  type Goal,
  type GoalId,
  oneOf,
  parseAccountId,
  parseCategoryId,
  parseEntryId,
  type TotalAmount,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import type { SortCursor } from './entry-sort-sql';
import type { FilteredPage } from './filtered-entries';
import { GOAL_SELECT, type GoalRow, rowToGoal } from './goal-row';
import {
  countLinkedEntries,
  GOAL_TRANSFER_HALF,
  LINKED_ENTRY_SORT,
  linkedEntriesWhere,
  listLinkedEntriesPage,
} from './linked-entries';
import { readSafeSum, safeSum, type SqlFragment } from './sql-fragment';

/** Saved of one Goal. */
export interface GoalSavedTotals {
  readonly saved: TotalAmount;
}

/** What the "Add Contribution" chip copies from the last Contribution; never its amount. */
export type LastContribution =
  | {
      readonly kind: 'entry';
      readonly accountId: AccountId;
      readonly categoryId: CategoryId | null;
      readonly subcategoryId: CategoryId | null;
    }
  | { readonly kind: 'transfer'; readonly fromId: AccountId; readonly toId: AccountId };

/** Goals in Plan order: the saved order, then name; the pin does not count. */
async function readGoals(client: ReadClient, archived: boolean): Promise<Goal[]> {
  const rows = await client.query<GoalRow>(
    `SELECT ${GOAL_SELECT} FROM goals WHERE is_archived = ? ORDER BY sort_order, name`,
    [archived ? 1 : 0],
  );
  return rows.flatMap((row) => rowToGoal(row) ?? []);
}

/** The open Goals in Plan order. */
export function listGoals(client: ReadClient): Promise<Goal[]> {
  return readGoals(client, false);
}

/** Only the archived Goals, in Plan order. */
export function listArchivedGoals(client: ReadClient): Promise<Goal[]> {
  return readGoals(client, true);
}

/** One Goal, open or archived, or null when it is gone or unreadable. */
export async function getGoal(client: ReadClient, id: GoalId): Promise<Goal | null> {
  const rows = await client.query<GoalRow>(`SELECT ${GOAL_SELECT} FROM goals WHERE id = ?`, [id]);
  return rows[0] === undefined ? null : rowToGoal(rows[0]);
}

/** The rows a Goal counts: a Standard Entry, or one half of a Transfer; the direction is the sign. */
const COUNTS = `(e.kind = 'standard' OR (e.kind = 'transfer' AND ${GOAL_TRANSFER_HALF}))`;
const ADDS = `e.direction = 'inflow' AND ${COUNTS}`;

/**
 * Saved (02 §4.7.1) as one SQL condition over `entries e`: Posted Entries linked to the Goal in its
 * currency that add or take out. The only SQL form of that rule.
 */
export function goalSavedWhere(goal: Pick<Goal, 'id' | 'currency'>): SqlFragment {
  return {
    sql: `e.goal_id = ? AND e.currency = ? AND e.status = 'posted'
      AND ${COUNTS}`,
    params: [goal.id, goal.currency],
  };
}

interface SavedRow extends Record<string, number | null> {
  total: number | null;
  total_too_large: number;
}

/** Saved of one Goal, in one read. */
export async function goalSavedTotals(
  client: ReadClient,
  goal: Pick<Goal, 'id' | 'currency'>,
): Promise<GoalSavedTotals> {
  const where = goalSavedWhere(goal);
  const rows = await client.query<SavedRow>(
    `SELECT ${safeSum("CASE e.direction WHEN 'inflow' THEN e.amount ELSE -e.amount END", 'total')}
     FROM entries e WHERE ${where.sql}`,
    [...where.params],
  );
  const row = rows[0];
  return { saved: readSafeSum(row?.total ?? null, row?.total_too_large ?? 0) };
}

/** Every Entry linked to the Goal, a Transfer once, by the half that counts; the list, its count and the lock of the currency share it. */
export const goalEntriesWhere = (goalId: GoalId): SqlFragment =>
  linkedEntriesWhere('goal_id', goalId);

/** One keyset page of the Goal's linked Entries (Posted, Scheduled, Skipped), newest first. */
export function listGoalEntriesPage(
  client: ReadClient,
  goalId: GoalId,
  cursor: SortCursor | null,
): Promise<FilteredPage> {
  return listLinkedEntriesPage(client, 'goal_id', goalId, cursor);
}

/** How many Entries the Goal page lists: every Entry linked to it, which also locks its currency (story 18). */
export function goalEntryCount(client: ReadClient, goalId: GoalId): Promise<number> {
  return countLinkedEntries(client, 'goal_id', goalId);
}

/**
 * The id, kind and Transfer group of every listed Entry, newest first, loaded or not (Select all):
 * what `selectionKeyOf` keys a row by.
 */
export async function listGoalEntryKeys(
  client: ReadClient,
  goalId: GoalId,
): Promise<Pick<Entry, 'id' | 'kind' | 'transferGroup'>[]> {
  const where = goalEntriesWhere(goalId);
  const rows = await client.query<{ id: string; kind: string; transfer_group: string | null }>(
    `SELECT e.id AS id, e.kind AS kind, e.transfer_group AS transfer_group FROM entries e
     WHERE ${where.sql} ORDER BY ${LINKED_ENTRY_SORT.orderBy.sql}`,
    [...where.params, ...LINKED_ENTRY_SORT.orderBy.params],
  );
  return rows.flatMap((row) => {
    const id = parseEntryId(row.id);
    const kind = oneOf(ENTRY_KINDS, row.kind);
    return id.ok && kind !== null
      ? [{ id: id.value, kind, transferGroup: row.transfer_group }]
      : [];
  });
}

interface LastRow extends Record<string, string | null> {
  kind: string;
  account_id: string | null;
  category_id: string | null;
  subcategory_id: string | null;
  from_account_id: string | null;
}

function parsed<T>(
  text: string | null,
  parse: (raw: string) => { ok: true; value: T } | { ok: false },
): T | null {
  const result = text === null ? null : parse(text);
  return result?.ok === true ? result.value : null;
}

/** The newest Posted Entry linked to the Goal that adds, as what the chip copies; null when none. */
export async function lastContribution(
  client: ReadClient,
  goalId: GoalId,
): Promise<LastContribution | null> {
  const rows = await client.query<LastRow>(
    `SELECT e.kind AS kind, e.account_id AS account_id, e.category_id AS category_id,
       e.subcategory_id AS subcategory_id,
       (SELECT p.account_id FROM entries p
         WHERE p.transfer_group = e.transfer_group AND p.id <> e.id) AS from_account_id
     FROM entries e WHERE e.goal_id = ? AND e.status = 'posted' AND ${ADDS}
     ORDER BY ${LINKED_ENTRY_SORT.orderBy.sql} LIMIT 1`,
    [goalId, ...LINKED_ENTRY_SORT.orderBy.params],
  );
  const row = rows[0];
  const accountId = row === undefined ? null : parsed(row.account_id, parseAccountId);
  if (row === undefined || accountId === null) return null;
  if (row.kind === 'transfer') {
    const fromId = parsed(row.from_account_id, parseAccountId);
    return fromId === null ? null : { kind: 'transfer', fromId, toId: accountId };
  }
  return {
    kind: 'entry',
    accountId,
    categoryId: parsed(row.category_id, parseCategoryId),
    subcategoryId: parsed(row.subcategory_id, parseCategoryId),
  };
}
