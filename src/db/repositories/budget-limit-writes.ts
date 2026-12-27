import {
  type Budget,
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  deleteMarker,
  limitRemovedRow,
  MAX_MINOR_UNITS,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { BUDGET_LIMIT_INSERT_SELECT, limitInsertParams } from './budget-row';
import { decimalsOf } from './custom-currency-repository';
import { guardedMarkerStatement } from './marker-statements';
import { SET_STAMP, type SqlFragment, upsertStamp, wherePart } from './sql-fragment';

/** What the typed number of a limit means: the Budget's mode and currency. */
export type LimitBasis = Pick<Budget, 'limitMode' | 'currency'>;

/**
 * Sets one Category Limit, replacing the one stored for the same (Budget, Category). Nothing is
 * written once the Budget or the Category is gone, so a delete or a merge that lands first never
 * leaves an orphan limit; nor, with `under`, once the Budget has another mode or currency than the
 * number was typed under. A caller that tells the person checks with `limitHeldBack`.
 */
export function upsertLimit(limit: BudgetLimit, now: UtcMillis, under?: LimitBasis): Statement {
  const same = under === undefined ? '' : ' AND limit_mode = ? AND currency = ?';
  return {
    sql: `${BUDGET_LIMIT_INSERT_SELECT}
      WHERE EXISTS (SELECT 1 FROM budgets WHERE id = ?${same})
        AND EXISTS (SELECT 1 FROM categories WHERE id = ?)
      ON CONFLICT (budget_id, category_id) DO UPDATE SET
        limit_amount = excluded.limit_amount, limit_share = excluded.limit_share,
        ${upsertStamp('budget_category_limits')}`,
    params: [
      ...limitInsertParams(limit, now),
      limit.budgetId,
      ...(under === undefined ? [] : [under.limitMode, under.currency]),
      limit.categoryId,
    ],
  };
}

/** 10 to the power of the SQL expression `n`, 0 to 8; 1 when `n` is below 0. */
const tens = (n: string): string => `CAST('1' || substr('00000000', 1, MAX(0, ${n})) AS INTEGER)`;

/**
 * Before a Budget gets `budget.currency`: each limit in Amount keeps its number under the new
 * currency's decimals. The SQL twin of `limitInDecimals`; past 64 bits the product is a float
 * above the largest amount, which `MIN` leaves for that integer. The old decimals are the stored
 * Budget's, so it must run before the Budget's UPDATE, in the same write, and then a second send
 * changes nothing. `heldBack` is that UPDATE's own condition and must read no limit.
 *
 * A limit is not stamped with `now`, as in `convertAllLimits`: nobody typed it, and `limitHeldBack`
 * would take a refused limit for a stored one. For M5: in a sync the newer row wins, so a limit
 * typed on another Device before the change can beat the rescaled one.
 */
export function limitsInCurrency(
  budget: Pick<Budget, 'id' | 'currency'>,
  heldBack: SqlFragment,
): Statement {
  const was = decimalsOf({ sql: 'budgets.currency', params: [] });
  const next = decimalsOf({ sql: '?', params: [budget.currency] });
  const up = tens('d.next - d.was');
  const down = tens('d.was - d.next');
  return {
    sql: `UPDATE budget_category_limits SET limit_amount = (
        SELECT MAX(1, MIN(${String(MAX_MINOR_UNITS)}, (limit_amount * ${up} + ${down} / 2) / ${down}))
        FROM (SELECT ${was.sql} AS was, ${next.sql} AS next FROM budgets WHERE id = ?) d),
      ${SET_STAMP}
      WHERE budget_id = ? AND limit_amount > 0 AND EXISTS (SELECT 1 FROM budgets
        WHERE id = ? AND NOT ${heldBack.sql} AND ${was.sql} <> ${next.sql})`,
    // 0: `SET_STAMP` gives the limit's own stamp plus 1.
    params: [
      ...[...was.params, ...next.params, budget.id, 0],
      ...[budget.id, budget.id, ...heldBack.params, ...was.params, ...next.params],
    ],
  };
}

/**
 * True when `upsertLimit`, pressed at `pressedAt` under `under`, wrote nothing: no Delete Marker of
 * the limit is newer than the press, and either the stored limit is older than the press, or none is
 * stored and its Budget or Category is gone or that Budget has another mode or currency. A Budget delete leaves
 * no marker of the limit: a limit that was stored, then lost with its Budget before this read, is
 * called held back too. The marker of the Category would not tell: it follows the Category's own
 * stamp, which can be ahead of this clock. A written limit is also called held back when its Budget
 * is deleted and restored before this read with the clock put back (seen in a storage test only).
 * A mode switch, and a currency change that rescales, give a limit its own stamp plus 1. So they
 * never hide a written limit, and make a refused one look written only when its stored stamp was
 * that close before the press (1 ms for each such write).
 */
export async function limitHeldBack(
  client: ReadClient,
  {
    budgetId,
    categoryId,
    under,
  }: Pick<BudgetLimit, 'budgetId' | 'categoryId'> & { readonly under?: LimitBasis },
  pressedAt: UtcMillis,
): Promise<boolean> {
  const { table, id } = limitRemovedRow(budgetId, categoryId);
  // A stored limit with at least the stamp of the press is taken for written.
  const [row] = await client.query<{ held: number }>(
    `SELECT NOT EXISTS (SELECT 1 FROM budget_category_limits
        WHERE budget_id = ? AND category_id = ? AND updated_at >= ?)
      AND (EXISTS (SELECT 1 FROM budget_category_limits WHERE budget_id = ? AND category_id = ?)
        OR NOT EXISTS (SELECT 1 FROM budgets WHERE id = ?)
        OR NOT EXISTS (SELECT 1 FROM categories WHERE id = ?)
        OR EXISTS (SELECT 1 FROM budgets WHERE id = ? AND (limit_mode <> ? OR currency <> ?)))
      AND NOT EXISTS (SELECT 1 FROM delete_markers
        WHERE table_name = ? AND row_id = ? AND deleted_at > ?) AS held`,
    [
      ...[budgetId, categoryId, pressedAt],
      ...[budgetId, categoryId, budgetId, categoryId],
      // Without a basis nothing differs.
      ...[budgetId, under?.limitMode ?? null, under?.currency ?? null],
      ...[table, id, pressedAt],
    ],
  );
  return row?.held === 1;
}

/**
 * Removes one Category Limit and writes its Delete Marker (Item ID `<budgetId>:<categoryId>`,
 * stamped in SQL from the limit's own stamp). `prefix` names the action. Nothing happens when
 * the limit is already gone.
 */
export function removeLimit(
  budgetId: BudgetId,
  categoryId: CategoryId,
  now: UtcMillis,
  prefix: string,
): Statement[] {
  const marker = deleteMarker(prefix, limitRemovedRow(budgetId, categoryId), now);
  const where = 'WHERE budget_id = ? AND category_id = ?';
  return [
    guardedMarkerStatement(marker, now, `FROM budget_category_limits ${where}`, [
      budgetId,
      categoryId,
    ]),
    {
      sql: `DELETE FROM budget_category_limits ${where}`,
      params: [budgetId, categoryId],
    },
  ];
}

/**
 * The guard "the Budget's limits are the ones stored now": as many, each with the same Category,
 * amount and share. As stored, so one the app cannot read holds nothing back; without the stamp,
 * as `unchangedSinceNow`.
 */
export async function limitsUnchangedSinceNow(
  client: ReadClient,
  id: BudgetId,
): Promise<SqlFragment> {
  const stored = `SELECT json_group_array(json_array(category_id, limit_amount, limit_share)) AS held
    FROM (SELECT * FROM budget_category_limits WHERE budget_id = ? ORDER BY category_id)`;
  const [row] = await client.query<{ held: string }>(stored, [id]);
  return { sql: `(${stored}) IS ?`, params: [id, row?.held ?? '[]'] };
}

/**
 * Switches the Budget and all its limits to `converted`'s mode, all or nothing: each limit row,
 * the Budget's `limit_mode` and both stamps. The Budget goes first, only while it is still in the
 * mode it was read in (so a conversion is never applied twice, also when it is sent again) and
 * while `unchanged` holds. Each limit runs only when the statement before it changed a row: the
 * first limit written changes the limits, so they cannot be asked again.
 *
 * A limit is not stamped with `now`: a switch puts it into another form, no person types it, and with
 * the time of the switch `limitHeldBack` would take a refused limit for a stored one. For M5: in a
 * sync the newer row wins, so a limit typed on another Device before the switch can beat the
 * switched one, and an amount lands in a Percent Budget.
 */
export function convertAllLimits(
  budget: Pick<Budget, 'id' | 'limitMode'>,
  converted: readonly BudgetLimit[],
  toMode: Budget['limitMode'],
  now: UtcMillis,
  unchanged?: SqlFragment,
): Statement[] {
  const inMode: SqlFragment = {
    sql: 'id = ? AND limit_mode = ?',
    params: [budget.id, budget.limitMode],
  };
  const where = unchanged === undefined ? inMode : wherePart(inMode, unchanged);
  return [
    {
      sql: `UPDATE budgets SET limit_mode = ?, ${SET_STAMP} WHERE ${where.sql}`,
      params: [toMode, now, ...where.params],
    },
    ...converted.map((limit): Statement => ({
      sql: `UPDATE budget_category_limits SET limit_amount = ?, limit_share = ?, ${SET_STAMP}
          WHERE budget_id = ? AND category_id = ? AND changes() = 1`,
      // 0: `SET_STAMP` gives the limit's own stamp plus 1.
      params: [limit.limitAmount, limit.limitShare, 0, limit.budgetId, limit.categoryId],
    })),
  ];
}
