import {
  HOME_BOOK_ID,
  minorUnits,
  parseAccountId,
  parseBookId,
  parseBudgetId,
  parseCategoryId,
  periodAt,
  type AccountId,
  type BookId,
  type Budget,
  type BudgetPeriod,
  type CategoryId,
} from '../..';
import { day, standardEntry, USD } from '../../__tests__/standard-entry-fixtures';

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('fixture');
  return r.value;
}

export const accId = (id: string): AccountId => must(parseAccountId(id));
export const catId = (id: string): CategoryId => must(parseCategoryId(id));
export const bookId = (id: string): BookId => must(parseBookId(id));
export const budgetId = (id: string) => must(parseBudgetId(id));
export const money = (n: number) => must(minorUnits(n));

/** A monthly Automatic Expense Budget of 500.00 in USD in Home, starting 2026-01-01. */
export function budget(over: Partial<Budget> = {}): Budget {
  return {
    id: budgetId('bud1'),
    name: 'Groceries',
    currency: USD,
    bookId: HOME_BOOK_ID,
    kind: 'automatic',
    side: 'expense',
    amount: money(50000),
    limitMode: 'fixed',
    periodUnit: 'monthly',
    periodLength: 1,
    startDate: day('2026-01-01'),
    endDate: null,
    accountIds: [],
    includedCategoryIds: [],
    excludedCategoryIds: [],
    countBalanceCorrections: false,
    countLoanEntries: false,
    countGoalDeposits: false,
    colour: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...over,
  };
}

export { standardEntry };

/** Period `k` of a Budget, which the test knows exists. */
export function periodOf(b: Budget, k: number): BudgetPeriod {
  const period = periodAt(b, k);
  if (period === null) throw new Error('fixture');
  return period;
}
