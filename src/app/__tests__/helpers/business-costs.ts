/** Names, seeds and steps for the tests of Business Costs in the forms (R22, R23, #987). */
import type { Statement } from '@/db';
import { bookSeed, testBook } from '@/db/testing';
import type { BookId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { type App, openMore, STUDIO } from './category-picker';

export const BUSINESS = 'cat-business-costs';
export const ADVERTISING = 'cat-business-costs-advertising';

/** The first choices of an Expense when nothing was used: the first 8 of the list. */
export const USUAL = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
];

export const INCOME_FIRST = [
  'Salary',
  'Pension and Retirement',
  'Government Benefits',
  'Business Income',
  'Savings and Investments',
  'Rental Income',
  'Family and Gifts',
  'Other Income',
];

/** Every main Expense Category of the list but Business Costs, which is the last one. */
export const WITHOUT_BUSINESS = [
  ...USUAL,
  'House and Garden',
  'Personal Care',
  'Clothing',
  'Transport',
  'Travel',
  'Entertainment',
  'Hobbies and Sports',
  'Children',
  'Pets',
  'Education',
  'Gifts and Giving',
  'Insurance',
  'Bank, Tax and Legal',
];
export const ALL_EXPENSE = [...WITHOUT_BUSINESS, 'Business Costs'];

export const archiveStudio: Statement = {
  sql: 'UPDATE books SET is_archived = 1 WHERE id = ?',
  params: [STUDIO],
};

/** A second active business Book, "Shop". */
export const WITH_SHOP: readonly Statement[] = bookSeed([
  testBook({ id: 'shop' as BookId, name: 'Shop', sortOrder: 2 }),
]);

/** What "More" lists, without its close button and the "Not sure" row (R12); closed again. */
export async function inMore(user: App['user'], place: HTMLElement) {
  const more = await openMore(user, place);
  const names = within(more)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent)
    .filter((name) => name !== 'Close category picker' && !name.startsWith('Not sure'));
  await user.click(within(more).getByRole('button', { name: 'Close category picker' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Category' })).toBeNull();
  });
  return names;
}

/** Picks a main Category in "More". */
export async function pickInMore(user: App['user'], place: HTMLElement, name: string) {
  const more = await openMore(user, place);
  await user.click(within(more).getByRole('button', { name }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Category' })).toBeNull();
  });
}

export const ofBusiness = (names: readonly (string | null)[]) =>
  names.filter((name) => name?.includes('Business Costs') === true);

/** Types `text` into the search of a choice and waits until the matches replaced the choices. */
export async function searched(
  user: App['user'],
  at: { field: () => HTMLElement; shown: () => (string | null)[] },
  text: string,
) {
  await user.clear(at.field());
  await user.type(at.field(), text);
  await waitFor(() => {
    expect(at.shown()).not.toContain('Groceries');
  });
  return at.shown();
}
