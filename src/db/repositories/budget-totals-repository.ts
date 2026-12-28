import type {
  BreakdownSlice,
  Budget,
  BudgetPeriod,
  BudgetPolicy,
  BudgetTotals,
  TotalAmount,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { budgetCountWhere, oncePerEntryWhere } from './budget-count-sql';
import { BUDGET_COUNT_JOINS, BUDGET_SIGNED_AMOUNT } from './budget-side-sql';
import { budgetSliceWhere } from './budget-slice-sql';
import { scopeOnlyContext } from './entry-filter-sql';
import { type SortCursor, sortSql } from './entry-sort-sql';
import { type FilteredPage, keysetPage } from './filtered-entries';
import { readSafeSum, safeSum, wherePart } from './sql-fragment';

type Window = Pick<BudgetPeriod, 'from' | 'to'>;

interface SumRow extends Record<string, number | null> {
  total: number | null;
  total_too_large: number;
}

async function sumFor(
  client: ReadClient,
  budget: Budget,
  period: Window,
  policy: BudgetPolicy,
): Promise<TotalAmount> {
  const where = budgetCountWhere(budget, period, policy);
  const rows = await client.query<SumRow>(
    `SELECT ${safeSum(BUDGET_SIGNED_AMOUNT, 'total')} FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${where.sql}`,
    [...where.params],
  );
  const row = rows[0];
  return readSafeSum(row?.total ?? null, row?.total_too_large ?? 0);
}

/** The realized and scheduled totals of a Budget in one period; a Refund reduces them. */
export async function budgetTotals(
  client: ReadClient,
  budget: Budget,
  period: Window,
): Promise<BudgetTotals> {
  const [realized, scheduled] = await Promise.all([
    sumFor(client, budget, period, 'realized'),
    sumFor(client, budget, period, 'scheduled'),
  ]);
  return { realized, scheduled };
}

/**
 * One keyset page of the Posted Entries a Budget counts in a period, newest first (`keysetPage`);
 * with a `slice`, only those of that Category.
 */
export async function listCountedPage(
  client: ReadClient,
  budget: Budget,
  period: Window,
  cursor: SortCursor | null,
  slice: BreakdownSlice | null = null,
): Promise<FilteredPage> {
  const sort = sortSql('newest', scopeOnlyContext({ kind: 'one', bookId: budget.bookId }));
  const counted = wherePart(
    budgetCountWhere(budget, period, 'realized'),
    slice === null ? null : budgetSliceWhere(slice),
  );
  return keysetPage(client, '', oncePerEntryWhere(period, counted), sort, cursor);
}
