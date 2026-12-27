import type { Budget, BudgetId, BudgetLimit, UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import {
  BUDGET_EDIT_COLUMNS,
  BUDGET_LIMIT_SELECT,
  BUDGET_SELECT,
  budgetInsertParams,
  budgetInsertSelect,
  type BudgetLimitRow,
  type BudgetRow,
  budgetEditParams,
  rowToBudget,
  rowToBudgetLimit,
} from './budget-row';
import { limitsInCurrency } from './budget-limit-writes';
export { convertAllLimits, removeLimit, upsertLimit } from './budget-limit-writes';
import { reorderStatements } from './reorder-statements';
import {
  archiveFlagStatement,
  joinFragments,
  type SqlFragment,
  updateRowStatement,
} from './sql-fragment';

/** One Budget with the Category Limits stored for it. */
export interface BudgetWithLimits {
  readonly budget: Budget;
  readonly limitCount: number;
  readonly limits: readonly BudgetLimit[];
}

/** Every Budget in Plan order, archived ones included (the screen splits them). */
export async function listBudgets(client: ReadClient): Promise<Budget[]> {
  const rows = await client.query<BudgetRow>(
    `SELECT ${BUDGET_SELECT} FROM budgets ORDER BY sort_order, name`,
  );
  return rows.flatMap((row) => rowToBudget(row) ?? []);
}

/** One Budget and its limits, or null when it is gone or unreadable. */
export async function getBudget(
  client: ReadClient,
  id: BudgetId,
): Promise<BudgetWithLimits | null> {
  const rows = await client.query<BudgetRow>(`SELECT ${BUDGET_SELECT} FROM budgets WHERE id = ?`, [
    id,
  ]);
  const budget = rows[0] === undefined ? null : rowToBudget(rows[0]);
  if (budget === null) return null;
  const limitRows = await client.query<BudgetLimitRow>(
    `SELECT ${BUDGET_LIMIT_SELECT}
     FROM budget_category_limits WHERE budget_id = ? ORDER BY category_id`,
    [id],
  );
  const limits = limitRows.flatMap((row) => rowToBudgetLimit(row) ?? []);
  return { budget, limitCount: limits.length, limits };
}

/** Every Category Limit of every Budget, in Budget then Category order (a read that spans Budgets). */
export async function listBudgetLimits(client: ReadClient): Promise<BudgetLimit[]> {
  const rows = await client.query<BudgetLimitRow>(
    `SELECT ${BUDGET_LIMIT_SELECT} FROM budget_category_limits ORDER BY budget_id, category_id`,
  );
  return rows.flatMap((row) => rowToBudgetLimit(row) ?? []);
}

const CATEGORY_COLUMNS = ['included_category_ids', 'excluded_category_ids'] as const;
/** The pick lists of a Budget: the column, the table its ids live in, the columns of the same choice. */
const PICK_LISTS = [
  { column: 'account_ids', table: 'accounts', beside: ['account_ids'], of: 'accountIds' },
  {
    column: CATEGORY_COLUMNS[0],
    table: 'categories',
    beside: CATEGORY_COLUMNS,
    of: 'includedCategoryIds',
  },
  {
    column: CATEGORY_COLUMNS[1],
    table: 'categories',
    beside: CATEGORY_COLUMNS,
    of: 'excludedCategoryIds',
  },
] as const;
type PickList = (typeof PICK_LISTS)[number];

const storedIds = (column: string) =>
  `json_each(CASE WHEN json_valid(${column}) THEN ${column} ELSE '[]' END)`;

/** True when `ids` hold one that is gone and that none of the stored `beside` columns names. */
const bringsInGone = (
  table: PickList['table'],
  ids: readonly string[],
  beside: readonly string[] = [],
  and = '',
): SqlFragment => ({
  sql: `EXISTS (SELECT 1 FROM json_each(?) WHERE value NOT IN (SELECT id FROM ${table})${beside
    .map((column) => ` AND value NOT IN (SELECT value FROM ${storedIds(column)})`)
    .join('')}${and})`,
  params: [JSON.stringify(ids)],
});
const goneAccount = (budget: Budget, beside?: readonly string[], and?: string) =>
  bringsInGone('accounts', budget.accountIds, beside, and);
const goneCategory = (budget: Budget, beside?: readonly string[], and?: string) =>
  bringsInGone(
    'categories',
    [...budget.includedCategoryIds, ...budget.excludedCategoryIds],
    beside,
    and,
  );
const goneIn = ({ table, beside }: PickList, budget: Budget, and?: string) =>
  table === 'accounts' ? goneAccount(budget, beside, and) : goneCategory(budget, beside, and);

/**
 * The new Budget lands last in Plan order, whatever `sortOrder` it carries. Nothing is written when
 * it names a Category or Account that is gone (`readBudgetSave` tells).
 */
export function createBudgetStatement(budget: Budget, now: UtcMillis): Statement {
  const gone = joinFragments([goneAccount(budget), goneCategory(budget)], ' OR ');
  return {
    sql: `${budgetInsertSelect('COALESCE(MAX(sort_order), -1) + 1')}
      FROM budgets HAVING NOT (${gone.sql})`,
    params: [...budgetInsertParams(budget), now, now, ...gone.params],
  };
}

/** Changes only what the editor shows; order, archive state and limit mode stay. */
export const updateBudgetStatement = (budget: Budget, now: UtcMillis): Statement =>
  updateRowStatement('budgets', BUDGET_EDIT_COLUMNS, budgetEditParams(budget), budget.id, now);

/** What the person took out of one list and added to it since the editor read `opened`. */
function listChange(budget: Budget, opened: Budget, { of }: PickList) {
  const sent: readonly string[] = budget[of];
  const was: readonly string[] = opened[of];
  return {
    removed: was.filter((id) => !sent.includes(id)),
    added: sent.filter((id) => !was.includes(id)),
  };
}

/** The list as sent; when it brings in a gone id, the stored one with the person's changes on it. */
function pickListValue(budget: Budget, opened: Budget, list: PickList): SqlFragment {
  const { column, table, of } = list;
  const gone = goneIn(list, budget);
  const { removed, added } = listChange(budget, opened, list);
  // An empty list would mean "all": then the stored one stays.
  return {
    sql: `CASE WHEN ${gone.sql} THEN COALESCE((SELECT json_group_array(value) FROM (
        SELECT value, 0 AS part, key FROM ${storedIds(column)}
          WHERE value NOT IN (SELECT value FROM json_each(?))
        UNION ALL SELECT value, 1, key FROM json_each(?) WHERE value IN (SELECT id FROM ${table})
          AND value NOT IN (SELECT value FROM ${storedIds(column)})
        ORDER BY 2, 3) HAVING COUNT(*) > 0), ${column}) ELSE ? END`,
    params: [...gone.params, ...[removed, added, budget[of]].map((ids) => JSON.stringify(ids))],
  };
}

/** True when a gone id is sent, no newly picked one is there and the stored lists are empty: it would stay "all". */
function staysAll(budget: Budget, opened: Budget, table: PickList['table']): SqlFragment {
  const lists = PICK_LISTS.filter((list) => list.table === table);
  const gone = table === 'accounts' ? goneAccount(budget) : goneCategory(budget);
  const added = lists.flatMap((list) => listChange(budget, opened, list).added);
  return {
    sql: `(${gone.sql} AND NOT EXISTS (SELECT 1 FROM json_each(?) WHERE value IN (SELECT id FROM ${table}))${lists
      .map(({ column }) => ` AND NOT EXISTS (SELECT 1 FROM ${storedIds(column)})`)
      .join('')})`,
    params: [...gone.params, JSON.stringify(added)],
  };
}

/**
 * True when a list brings in a gone id and the currency, Side or "Only selected" / "All except"
 * changes too, or when a Budget that counts all is sent a gone id and no newly picked one is there.
 */
function heldBackSql(budget: Budget, opened: Budget): SqlFragment {
  const category = goneCategory(budget, CATEGORY_COLUMNS);
  const account = goneAccount(budget, ['account_ids']);
  const otherList = CATEGORY_COLUMNS[budget.includedCategoryIds.length > 0 ? 1 : 0];
  const all = joinFragments(
    [staysAll(budget, opened, 'accounts'), staysAll(budget, opened, 'categories')],
    ' OR ',
  );
  return {
    sql: `(((currency <> ? OR side <> ?) AND (${account.sql} OR ${category.sql}))
      OR (${category.sql} AND EXISTS (SELECT 1 FROM ${storedIds(otherList)})) OR ${all.sql})`,
    params: [
      budget.currency,
      budget.side,
      ...account.params,
      ...category.params,
      ...category.params,
      ...all.params,
    ],
  };
}

/**
 * The editor's save, decided when it is written: a merge or delete may have landed since the editor
 * read `opened`. A list that names a gone id which the stored Budget does not name is not stored: the
 * stored list stays, with what the person took out and added put on it. Such a save writes nothing
 * when it also changes the currency, Side or "Only selected", or when the stored Budget counts all
 * and no id the person added is there (also when only the name was changed). Else the row is as sent.
 * Its stamp is at least 2 above the Delete Markers of the sent ids: `NOT_SINCE` counts on that 2.
 */
export function saveBudgetStatement(budget: Budget, opened: Budget, now: UtcMillis): Statement {
  const values = budgetEditParams(budget);
  const set = BUDGET_EDIT_COLUMNS.map((column, i): SqlFragment => {
    const list = PICK_LISTS.find((pick) => pick.column === column);
    if (list === undefined) return { sql: `${column} = ?`, params: [values[i] ?? null] };
    const value = pickListValue(budget, opened, list);
    return { sql: `${column} = ${value.sql}`, params: value.params };
  });
  const { sql, params } = joinFragments(set, ', ');
  const held = heldBackSql(budget, opened);
  const sent = JSON.stringify(PICK_LISTS.flatMap(({ of }): readonly string[] => budget[of]));
  return {
    sql: `UPDATE budgets SET ${sql}, updated_at = MAX(?, updated_at + 1,
        (SELECT COALESCE(MAX(deleted_at), 0) + 2 FROM delete_markers
          WHERE row_id IN (SELECT value FROM json_each(?))))
      WHERE id = ? AND NOT ${held.sql}`,
    params: [...params, now, sent, budget.id, ...held.params],
  };
}

/**
 * The editor's save as one write. The limits come first, from the stored currency, and are held back
 * with the Budget (`limitsInCurrency`).
 */
export const saveBudgetStatements = (
  budget: Budget,
  opened: Budget,
  now: UtcMillis,
): Statement[] => [
  limitsInCurrency(budget, heldBackSql(budget, opened)),
  saveBudgetStatement(budget, opened, now),
];

export type GoneChoice = 'category' | 'account';
/** What became of a save of the editor; `gone` names the lists that may not be as the person meant. */
export type BudgetSaved =
  { readonly kind: 'saved'; readonly gone: readonly GoneChoice[] } | { readonly kind: 'not-saved' };

/** True when the new Budget was held back: not stored, and not deleted since the press. */
export async function budgetNotCreated(
  client: ReadClient,
  id: BudgetId,
  pressedAt: UtcMillis,
): Promise<boolean> {
  const [row] = await client.query<{ held: number }>(
    `SELECT NOT EXISTS (SELECT 1 FROM budgets WHERE id = ?) AND NOT EXISTS (SELECT 1 FROM delete_markers
      WHERE table_name = 'budgets' AND row_id = ? AND deleted_at > ?) AS held`,
    [id, id, pressedAt],
  );
  return row?.held === 1;
}

/**
 * Leaves out an id that went after the save. The save stamps the Budget at least 2 above a marker that
 * was there; a merge after it stamps the Budget 1 up at least, and its marker can be 1 below that.
 */
const NOT_SINCE = ` AND NOT EXISTS (SELECT 1 FROM delete_markers
  WHERE row_id = value AND deleted_at >= budgets.updated_at - 1)`;

/**
 * What `saveBudgetStatement` did; read after it, from what is stored now. Held back: the Budget still
 * differs from the save in what held it. A list lost something: it brings in an id that was gone
 * already, not one that a merge took after the save (`NOT_SINCE`).
 */
export async function readBudgetSave(
  client: ReadClient,
  budget: Budget,
  opened: Budget,
): Promise<BudgetSaved> {
  const parts = PICK_LISTS.map((list, i): SqlFragment => {
    const gone = goneIn(list, budget, NOT_SINCE);
    const { removed, added } = listChange(budget, opened, list);
    const lost = bringsInGone(list.table, added, [], NOT_SINCE);
    return {
      sql: `${gone.sql} AND (? OR ${lost.sql}) AS told_${String(i)}`,
      params: [...gone.params, removed.length, ...lost.params],
    };
  });
  const held = heldBackSql(budget, opened);
  const told = joinFragments(parts, ', ');
  const [row] = await client.query<Record<string, number>>(
    `SELECT ${held.sql} AS held, ${told.sql} FROM budgets WHERE id = ?`,
    [...held.params, ...told.params, budget.id],
  );
  if (row?.held === 1) return { kind: 'not-saved' };
  const names = PICK_LISTS.flatMap(({ table }, i): GoneChoice[] =>
    row?.[`told_${String(i)}`] === 1 ? [table === 'accounts' ? 'account' : 'category'] : [],
  );
  return { kind: 'saved', gone: [...new Set(names)] };
}

export function archiveBudgetStatement(budgetId: BudgetId, now: UtcMillis): Statement {
  return archiveFlagStatement('budgets', budgetId, true, now);
}

export function unarchiveBudgetStatement(budgetId: BudgetId, now: UtcMillis): Statement {
  return archiveFlagStatement('budgets', budgetId, false, now);
}

/** One update per Budget whose place changed; `orderedIds` is the new order. */
export function reorderBudgetsStatements(
  current: readonly Budget[],
  orderedIds: readonly BudgetId[],
  now: UtcMillis,
): Statement[] {
  return reorderStatements('budgets', current, orderedIds, now);
}
