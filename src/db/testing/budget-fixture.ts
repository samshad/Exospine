import {
  type AccountId,
  type Budget,
  type BudgetId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type MinorUnits,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { BUDGET_EDIT_COLUMNS, budgetEditParams } from '../repositories/budget-row';
import { placeholders } from '../repositories/sql-fragment';

/** A valid open Automatic monthly expense Budget in CAD (Home Book); override any field. */
export function testBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: 'budget-1' as BudgetId,
    name: 'Groceries',
    currency: 'CAD' as CurrencyCode,
    bookId: 'home' as BookId,
    kind: 'automatic',
    side: 'expense',
    amount: 60000 as MinorUnits,
    limitMode: 'fixed',
    periodUnit: 'monthly',
    periodLength: 1,
    startDate: '2026-01-01' as CivilDate,
    endDate: null,
    accountIds: [] as AccountId[],
    includedCategoryIds: [] as CategoryId[],
    excludedCategoryIds: [] as CategoryId[],
    countBalanceCorrections: false,
    countLoanEntries: false,
    countGoalDeposits: false,
    colour: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...overrides,
  };
}

/**
 * One insert that stores the Budget exactly as given, for tests that need it already saved. Unlike
 * a real create it keeps `sortOrder`. Stored `created_at` and `updated_at` are 0.
 */
export function budgetStatement(budget: Budget): Statement {
  return {
    sql: `INSERT INTO budgets (id, ${BUDGET_EDIT_COLUMNS.join(', ')}, limit_mode, is_archived,
        sort_order, created_at, updated_at)
      VALUES (?, ${placeholders(BUDGET_EDIT_COLUMNS.length)}, ?, ?, ?, 0, 0)`,
    params: [
      budget.id,
      ...budgetEditParams(budget),
      budget.limitMode,
      budget.isArchived ? 1 : 0,
      budget.sortOrder,
    ],
  };
}
