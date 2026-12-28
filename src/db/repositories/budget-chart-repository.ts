import type {
  Budget,
  BudgetPeriod,
  BreakdownSlice,
  CategoryId,
  CategoryTotal,
  CivilDate,
  DayTotal,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { budgetCountWhere } from './budget-count-sql';
import {
  BUDGET_COUNT_JOINS,
  BUDGET_SIGNED_AMOUNT,
  PART_CATEGORY,
  PART_SUBCATEGORY,
} from './budget-side-sql';
import { budgetSliceWhere } from './budget-slice-sql';
import { readSafeSum, safeSum, wherePart } from './sql-fragment';

type Window = Pick<BudgetPeriod, 'from' | 'to'>;

interface TotalRow extends Record<string, string | number | null> {
  entries: number;
  total: number | null;
  total_too_large: number;
}

interface CategoryRow extends TotalRow {
  category_id: string | null;
  subcategory_id: string | null;
}

interface DayRow extends TotalRow {
  day: string;
}

/**
 * The counted total of each Category in a period (the `realized` policy of `budgetCountWhere`):
 * one row per Category and Subcategory pair, Side-signed, with its Entry count.
 */
export async function budgetCategoryTotals(
  client: ReadClient,
  budget: Budget,
  period: Window,
): Promise<CategoryTotal[]> {
  const where = budgetCountWhere(budget, period, 'realized');
  const rows = await client.query<CategoryRow>(
    `SELECT ${PART_CATEGORY} AS category_id, ${PART_SUBCATEGORY} AS subcategory_id,
      COUNT(*) AS entries, ${safeSum(BUDGET_SIGNED_AMOUNT, 'total')}
    FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${where.sql}
    GROUP BY 1, 2 ORDER BY 1, 2`,
    [...where.params],
  );
  return rows.map((row) => ({
    categoryId: row.category_id as CategoryId | null,
    subcategoryId: row.subcategory_id as CategoryId | null,
    entries: row.entries,
    total: readSafeSum(row.total, row.total_too_large),
  }));
}

/**
 * The counted total of each day in a window, in day order, optionally for one Category slice: the
 * same count rule `AND` the slice. History reads one window for all its periods.
 */
export async function budgetDayTotals(
  client: ReadClient,
  budget: Budget,
  window: Window,
  slice: BreakdownSlice | null,
): Promise<DayTotal[]> {
  const where = wherePart(
    budgetCountWhere(budget, window, 'realized'),
    slice === null ? null : budgetSliceWhere(slice),
  );
  const rows = await client.query<DayRow>(
    `SELECT e.occurred_on AS day, COUNT(DISTINCT e.id) AS entries, ${safeSum(BUDGET_SIGNED_AMOUNT, 'total')}
    FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${where.sql}
    GROUP BY e.occurred_on ORDER BY e.occurred_on`,
    [...where.params],
  );
  return rows.map((row) => ({
    day: row.day as CivilDate,
    entries: row.entries,
    total: readSafeSum(row.total, row.total_too_large),
  }));
}
