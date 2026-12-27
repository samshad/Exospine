import {
  type Budget,
  type BudgetId,
  type BudgetLimit,
  buildDeleteBundle,
  type RecentlyDeletedItem,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { limitsUnchangedSinceNow } from './budget-limit-writes';
import { getBudget } from './budgets-repository';
import {
  gated,
  groupBegun,
  guardedBundleStatements,
  unchangedSinceNow,
} from './guarded-delete-statements';
import { restoreStatements } from './recently-deleted-restore';
import { SET_STAMP, type SqlFragment, wherePart } from './sql-fragment';

/** The Entries tied to a Budget: put on it (Manual) or kept out of it (excluded). */
export interface BudgetLinkedIds {
  readonly manualEntryIds: readonly string[];
  readonly excludedEntryIds: readonly string[];
}

/** The ids of the live Entries linked to the Budget, oldest id first. */
export async function listBudgetLinks(
  client: ReadClient,
  budgetId: BudgetId,
): Promise<BudgetLinkedIds> {
  const [manual, excluded] = await Promise.all([
    client.query<{ id: string }>('SELECT id FROM entries WHERE manual_budget_id = ? ORDER BY id', [
      budgetId,
    ]),
    client.query<{ id: string }>(
      `SELECT id FROM entries
        WHERE EXISTS (SELECT 1 FROM json_each(entries.excluded_budget_ids) WHERE value = ?)
        ORDER BY id`,
      [budgetId],
    ),
  ]);
  return {
    manualEntryIds: manual.map((row) => row.id),
    excludedEntryIds: excluded.map((row) => row.id),
  };
}

/** Sets the Manual Budget of every Entry on the Budget to none, stamping each one; chosen in SQL, so late links go too. */
export function clearManualLinksStatement(budgetId: string, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET manual_budget_id = NULL, ${SET_STAMP}
      WHERE manual_budget_id = ?`,
    params: [now, budgetId],
  };
}

/** Takes the Budget id out of `excluded_budget_ids` on every Entry that holds it, keeping the others in order. */
export function clearExcludedLinksStatement(budgetId: string, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET excluded_budget_ids = (
        SELECT COALESCE(json_group_array(value), '[]')
        FROM json_each(entries.excluded_budget_ids) WHERE value <> ?
      ), ${SET_STAMP}
      WHERE EXISTS (SELECT 1 FROM json_each(entries.excluded_budget_ids) WHERE value = ?)`,
    params: [budgetId, now, budgetId],
  };
}

/**
 * One batch: the Budget and its Category Limits move to Recently Deleted with the Budget's Delete
 * Marker (stamped in SQL), and its Manual and excluded links are cleared on every Entry that holds
 * them (chosen in SQL, so one linked after the read goes too), all in the same write. `linked`
 * only fills the bin item, so Undo relinks the Entries read. The limits carry no marker of their
 * own; the Budget's marker covers them. It writes nothing when the Budget is already gone, or
 * when the row or the limits are not as `unchanged` says they were read.
 */
export function deleteBudgetStatements(
  budget: Budget,
  limits: readonly BudgetLimit[],
  linked: BudgetLinkedIds,
  now: UtcMillis,
  groupId: string,
  unchanged?: { readonly row: SqlFragment; readonly limits: SqlFragment },
): Statement[] {
  const row = unchanged?.row ?? {
    sql: 'EXISTS (SELECT 1 FROM budgets WHERE id = ?)',
    params: [budget.id],
  };
  const bundle = buildDeleteBundle([{ type: 'budget', budget, limits, ...linked }], now, groupId);
  // The batch removes the limits one by one, so only the marker, which comes first, can ask for them.
  const first = unchanged === undefined ? row : wherePart(row, unchanged.limits);
  const later = wherePart(groupBegun(bundle), row);
  const clear = [
    clearManualLinksStatement(budget.id, now),
    clearExcludedLinksStatement(budget.id, now),
  ].map((statement) => gated(statement, later));
  return guardedBundleStatements(bundle, first, now, clear, later);
}

/** Brings the Budget, its limits and its links back (the links only where they still fit). */
export function undoDeleteBudgetStatements(item: RecentlyDeletedItem, now: UtcMillis): Statement[] {
  return restoreStatements(item, now);
}

/** Reads a Budget with its limits and linked Entries and plans its delete; null when it is already gone. */
export async function planDeleteBudget(
  client: ReadClient,
  budgetId: BudgetId,
  now: UtcMillis,
  groupId: string,
): Promise<Statement[] | null> {
  // Both before the Budget is read: what is saved after them holds the delete back.
  const row = await unchangedSinceNow(client, 'budgets', budgetId);
  const limits = await limitsUnchangedSinceNow(client, budgetId);
  const [stored, linked] = await Promise.all([
    getBudget(client, budgetId),
    listBudgetLinks(client, budgetId),
  ]);
  return stored === null
    ? null
    : deleteBudgetStatements(stored.budget, stored.limits, linked, now, groupId, { row, limits });
}
