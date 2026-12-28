/** The Loan, Goal and Budget forms, each on a saved row of 1150.00 USD or new (#700). */
import { accountStatement, testAccount } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, Budget, BudgetId, CurrencyCode, Goal } from '@/domain';
import { fireEvent, screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';
import { CATALOG, savedLoan } from './loan-editor-setup';

const USD = 'USD' as CurrencyCode;

/** Accounts beside the CAD Cash one, so every form offers USD and JPY. */
const ACCOUNTS = (
  [
    ['acc-usd', 'Dollars', 'USD'],
    ['acc-jpy', 'Yen', 'JPY'],
  ] as const
).map(([id, name, currency]) =>
  accountStatement(testAccount({ id: id as AccountId, name, currency: currency as CurrencyCode })),
);

export const FORMS = [
  {
    form: 'Loan',
    saved: { path: '/plan/loans/loan-1/edit', dialog: 'Edit loan' },
    created: { path: '/plan/loans/new', dialog: 'New loan' },
    seed: [...CATALOG, ...savedLoan({ currency: USD, principal: 115000 as never })],
    name: 'Loan name',
    amount: 'Loan amount',
    stored: 'SELECT principal AS amount, currency FROM loans',
  },
  {
    form: 'Goal',
    saved: { path: '/plan/goals/goal-1/edit', dialog: 'Edit goal' },
    created: { path: '/plan/goals/new', dialog: 'New goal' },
    seed: [
      goalStatement(testGoal({ currency: USD, targetAmount: 115000 as Goal['targetAmount'] })),
    ],
    name: 'Goal name',
    amount: 'Target amount',
    stored: 'SELECT target_amount AS amount, currency FROM goals',
  },
  {
    form: 'Budget',
    saved: { path: '/plan/budgets/b-1/edit', dialog: 'Edit budget' },
    created: { path: '/plan/budgets/new', dialog: 'New budget' },
    seed: [
      budgetStatement(
        testBudget({ id: 'b-1' as BudgetId, currency: USD, amount: 115000 as Budget['amount'] }),
      ),
    ],
    name: 'Budget name',
    amount: 'Amount',
    stored: 'SELECT amount, currency FROM budgets',
  },
] as const;

export async function openForm(of: (typeof FORMS)[number], which: 'saved' | 'created') {
  const { path, dialog } = of[which];
  const app = await openKeptApp(path, [...ACCOUNTS, ...of.seed]);
  await screen.findByRole('dialog', { name: dialog });
  await app.settle();
  const form = () => within(screen.getByRole('dialog', { name: dialog }));
  // A new Loan takes its Account's currency; only without an Account does it offer its own.
  if (of.form === 'Loan' && which === 'created') {
    await app.user.click(form().getByRole('radio', { name: /^Not from my accounts/ }));
    await app.settle();
  }
  const amount = () => form().getByLabelText<HTMLInputElement>(of.amount);
  return {
    ...app,
    form,
    amount,
    /** Fills the amount without the field ever being focused or left. */
    fill: async (text: string) => {
      fireEvent.change(amount(), { target: { value: text } });
      await app.settle();
    },
    pick: async (currency: string) => {
      const pills = within(form().getByRole('radiogroup', { name: 'Currency' }));
      await app.user.click(pills.getByRole('radio', { name: new RegExp(`^${currency}`) }));
      await app.settle();
    },
    saveButton: () => form().getByRole('button', { name: /^Save$/ }),
    stored: () => app.query(of.stored),
  };
}
