/**
 * For the places that keep only the main Category (R18, #987): the line they show, a pick from the
 * search, and the Loans of the payment and Forgive tests.
 */
import type { Statement } from '@/db';
import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { AccountId, LoanDirection, LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { type App, choice, FULL_PERSON } from './category-picker';
import { loanRow } from './loan-seed';

export const keptOnly = (main: string, sub: string) =>
  `${main} is chosen. Only the main category is kept here, not "${sub}".`;

export const keptLine = (place: HTMLElement) =>
  within(place).queryByText(/Only the main category is kept here/);

export const INTEREST_UNDER = 'Count interest and fees under';

/** The first choices of a new person who has used nothing, in the order of the list. */
export const FIRST_EXPENSES = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
];

/** Types `text` into the search of one Category choice and taps `match`. */
export async function pickFound(
  user: App['user'],
  place: HTMLElement,
  label: string,
  text: string,
  match: string,
) {
  const picker = choice(place, label);
  await user.type(picker.field(), text);
  await user.click(picker.button(match));
}

/** After a pick of `sub`: its main Category is the chosen one, the search is empty, the line shows. */
export function expectPicked(place: HTMLElement, label: string, main: string, sub: string) {
  expect(choice(place, label).chosen()).toEqual([main]);
  expect(choice(place, label).field()).toHaveValue('');
  expect(within(place).getByText(keptOnly(main, sub))).toBeVisible();
}

/** The stored choice is shown again, without the line. */
export function expectShown(place: HTMLElement, label: string, main: string) {
  expect(choice(place, label).chosen()).toEqual([main]);
  expect(keptLine(place)).toBeNull();
}

/** A Flexible Loan of 1,000.00 "Loan to Sam" that moved money through the Cash Account. */
export const samLoan = (direction: LoanDirection): Statement[] => [
  loanStatement(
    testLoan({
      id: 'l1' as LoanId,
      name: 'Loan to Sam',
      direction,
      startMode: 'account',
      accountId: 'default' as AccountId,
      countedCategoryId: null,
      interestCategoryId: null,
    }),
  ),
  ...entrySeed([loanRow('p1', 'l1' as LoanId, 'loan-principal', 100000)]),
];

export const personWith = (...more: readonly Statement[][]): Statement[] => [
  ...FULL_PERSON,
  ...more.flat(),
];

export const dialog = (name: string) => screen.findByRole('dialog', { name });
