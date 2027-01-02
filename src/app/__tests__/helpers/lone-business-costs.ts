/**
 * A person whose only main Expense Category left is Business Costs, their Loan "Loan to Sam", and the
 * forms that keep an Expense Category for a Loan (R22, #987).
 */
import type { Statement } from '@/db';
import { entrySeed, loanRow, loanStatement, testLoan } from '@/db/testing';
import type { AccountId, Loan, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { BUSINESS } from './business-costs';
import { type App, choice, FULL_PERSON, openApp } from './category-picker';
import { dialog, INTEREST_UNDER } from './main-category-only';

export const NONE_FOR_PAYMENTS = 'There is no category for these payments yet. Add one first.';
export const NONE_FOR_FORGIVE = 'Add an Expense category first';
export const INTEREST_FIELD = 'Interest or fees in this payment';

/** Archiving a main Category archives its Subcategories too (02 §4.5.3). */
const archiveAllBut = (...kept: string[]): Statement => {
  const marks = kept.map(() => '?').join(', ');
  return {
    sql: `UPDATE categories SET is_archived = 1 WHERE kind = 'expense'
      AND id NOT IN (${marks}) AND (parent_id IS NULL OR parent_id NOT IN (${marks}))`,
    params: [...kept, ...kept],
  };
};

/** Every main Expense Category archived but Business Costs. */
export const LONE = archiveAllBut(BUSINESS);
/** The neighbour: Pets is active too. */
export const WITH_PETS = archiveAllBut(BUSINESS, 'cat-pets');

const BY_ACCOUNT = { startMode: 'account', accountId: 'default' as AccountId } as const;
export const PURCHASE: Partial<Loan> = { direction: 'borrowed' };
export const TO_ACCOUNT: Partial<Loan> = { direction: 'borrowed', ...BY_ACCOUNT };
export const LENT: Partial<Loan> = { direction: 'lent', ...BY_ACCOUNT };

/** "Loan to Sam" of 1,000.00 in Home, with no stored Category unless `over` names one. */
const samWith = (over: Partial<Loan>): Statement[] => [
  loanStatement(
    testLoan({
      id: 'l1' as LoanId,
      name: 'Loan to Sam',
      countedCategoryId: null,
      interestCategoryId: null,
      ...over,
    }),
  ),
  ...entrySeed([loanRow('p1', 'l1' as LoanId, 'loan-principal', 100000)]),
];

export const openLoan = (path: string, loan: Partial<Loan>, ...first: Statement[]) =>
  openApp(path, [...FULL_PERSON, ...first, ...samWith(loan)]);

export async function editor() {
  const form = await dialog('Edit loan');
  await within(form).findByLabelText('Loan name');
  return form;
}

async function typeInterest(app: App, form: HTMLElement) {
  await app.user.type(await within(form).findByLabelText('Amount'), '50');
  await app.user.type(await within(form).findByLabelText(INTEREST_FIELD), '5');
  return form;
}

export async function payFromLoan(app: App) {
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  return typeInterest(app, await dialog('Pay loan'));
}

export async function payInEntryForm(app: App) {
  const form = await dialog('New entry');
  await app.user.type(await within(form).findByLabelText('Amount'), '50');
  await app.user.click(await within(form).findByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name: 'Loan to Sam' }));
  await app.user.clear(within(form).getByLabelText('Amount'));
  return typeInterest(app, form);
}

export async function forgiveAsExpense(app: App) {
  await app.user.click(await screen.findByRole('button', { name: 'Forgive remaining' }));
  const form = await dialog('Forgive remaining');
  await app.user.click(await within(form).findByRole('radio', { name: 'Count as expense' }));
  return form;
}

/** Every row a payment or Forgive added to the Loan. */
export const addedRows = (app: App) =>
  app.query(
    "SELECT category_id, subcategory_id, amount FROM entries WHERE loan_id = 'l1' AND id <> 'p1'",
  );

export async function press(app: App, form: HTMLElement, name: string) {
  await app.user.click(within(form).getByRole('button', { name }));
}

/** Waits until the form with the button `name` has closed. */
export async function sent(app: App, form: HTMLElement, name: string) {
  await press(app, form, name);
  await waitFor(() => {
    expect(form).not.toBeInTheDocument();
  });
}

/** Chooses Business Costs in the field `label`, whether or not the form chose it already. */
export async function chooseBusiness(app: App, form: HTMLElement, label: string) {
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  const category = choice(form, label);
  if (!category.chosen().includes('Business Costs')) {
    await app.user.click(category.button('Business Costs'));
  }
  expect(category.chosen()).toEqual(['Business Costs']);
}

export interface LoanForm {
  form: string;
  path: string;
  label: string;
  loan: Partial<Loan>;
  open: (app: App) => Promise<HTMLElement>;
}

const EDIT = '/plan/loans/l1/edit';

export const EDITORS: readonly [LoanForm, LoanForm] = [
  {
    form: 'the Loan editor, Category',
    path: EDIT,
    label: 'Category',
    loan: PURCHASE,
    open: editor,
  },
  {
    form: 'the Loan editor, interest Category',
    path: EDIT,
    label: INTEREST_UNDER,
    loan: TO_ACCOUNT,
    open: editor,
  },
];

export const PAYMENTS = [
  {
    form: 'a payment from the Loan page',
    path: '/plan/loans/l1',
    label: INTEREST_UNDER,
    loan: TO_ACCOUNT,
    open: payFromLoan,
    submit: 'Pay',
  },
  {
    form: 'a payment in the Entry form',
    path: '/entries/new',
    label: INTEREST_UNDER,
    loan: TO_ACCOUNT,
    open: payInEntryForm,
    submit: 'Save',
  },
];
