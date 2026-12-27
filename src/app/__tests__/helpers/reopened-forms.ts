/** The Account, Budget and Goal forms, for the story of a form opened again while it saves. */
import { accountStatement, testAccount } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, BudgetId, GoalId } from '@/domain';

export const REOPENED = [
  {
    form: 'Edit account',
    path: '/accounts/trip/edit',
    other: '/accounts/other/edit',
    field: 'Name',
    second: /^Last 4 digits/,
    typed: '1234',
    row: "SELECT name, last4 AS second FROM accounts WHERE id = 'trip'",
    before: { name: 'Trip', second: null },
    renamed: { name: 'Travel', second: null },
    after: { name: 'Travel', second: '1234' },
    remove: "DELETE FROM accounts WHERE id = 'trip'",
    listRead: 'FROM accounts ORDER BY',
    seed: [
      accountStatement(testAccount({ id: 'trip' as AccountId, name: 'Trip' })),
      accountStatement(testAccount({ id: 'other' as AccountId, name: 'Other', sortOrder: 1 })),
    ],
  },
  {
    form: 'Edit budget',
    path: '/plan/budgets/trip/edit',
    other: '/plan/budgets/other/edit',
    field: 'Budget name',
    second: 'Amount',
    typed: '50',
    row: "SELECT name, amount AS second FROM budgets WHERE id = 'trip'",
    before: { name: 'Trip', second: 60000 },
    renamed: { name: 'Travel', second: 60000 },
    after: { name: 'Travel', second: 5000 },
    remove: "DELETE FROM budgets WHERE id = 'trip'",
    listRead: 'FROM budgets ORDER BY',
    seed: [
      budgetStatement(testBudget({ id: 'trip' as BudgetId, name: 'Trip' })),
      budgetStatement(testBudget({ id: 'other' as BudgetId, name: 'Other', sortOrder: 1 })),
    ],
  },
  {
    form: 'Edit goal',
    path: '/plan/goals/trip/edit',
    other: '/plan/goals/other/edit',
    field: 'Goal name',
    second: 'Target amount',
    typed: '50',
    row: "SELECT name, target_amount AS second FROM goals WHERE id = 'trip'",
    before: { name: 'Trip', second: 100000 },
    renamed: { name: 'Travel', second: 100000 },
    after: { name: 'Travel', second: 5000 },
    remove: "DELETE FROM goals WHERE id = 'trip'",
    listRead: 'FROM goals WHERE id = ?',
    seed: [
      goalStatement(testGoal({ id: 'trip' as GoalId, name: 'Trip' })),
      goalStatement(testGoal({ id: 'other' as GoalId, name: 'Other', sortOrder: 1 })),
    ],
  },
] as const;

export const NEW_FORMS = [
  {
    form: 'Add account',
    path: '/accounts/new',
    edit: 'Edit account',
    editPath: (id: string) => `/accounts/${id}/edit`,
    field: 'Name',
    amount: null,
    id: "SELECT id FROM accounts WHERE name = 'Travel'",
  },
  {
    form: 'New budget',
    path: '/plan/budgets/new',
    edit: 'Edit budget',
    editPath: (id: string) => `/plan/budgets/${id}/edit`,
    field: 'Budget name',
    amount: 'Amount',
    id: "SELECT id FROM budgets WHERE name = 'Travel'",
  },
  {
    form: 'New goal',
    path: '/plan/goals/new',
    edit: 'Edit goal',
    editPath: (id: string) => `/plan/goals/${id}/edit`,
    field: 'Goal name',
    amount: 'Target amount',
    id: "SELECT id FROM goals WHERE name = 'Travel'",
  },
] as const;
