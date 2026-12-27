import type { Statement } from '@/db';
import { bookSeed } from '@/db/testing';
import type { CurrencyCode, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';
import { CATALOG, INCOME, savedLoan } from './loan-editor-setup';
import { rateRow, SHOP, TAX_ON } from './tax-entry-seed';

export const HELP = 'Tax on what you bought. It counts once, on the start date.';
export const EXCEEDS = "Tax can't be more than the amount.";
export const EDIT = '/plan/loans/loan-1/edit';

/** A Business Book, a Category and the rate "HST 15%"; Tax is off without `TAX_ON`. */
export const BOOKS_SEED: readonly Statement[] = [
  ...CATALOG,
  ...bookSeed([SHOP]),
  rateRow('r15', 'HST', 15000, { isDefault: true }),
];
export const SEED: readonly Statement[] = [...BOOKS_SEED, TAX_ON];

/** The Shop's store-financed Loan "Till" of 1150.00. */
export const till = (currency = 'USD') =>
  savedLoan({
    name: 'Till',
    direction: 'borrowed',
    bookId: SHOP.id,
    currency: currency as CurrencyCode,
    principal: 115000 as MinorUnits,
    countedCategoryId: INCOME.id,
  });

/** A stored tax on the start row, typed by hand. */
export const storedTax = (minor: number): Statement => ({
  sql: `UPDATE entries SET tax_amount = ${String(minor)}, tax_is_manual = 1
    WHERE kind = 'loan-principal'`,
  params: [],
});

/** The app on the editor of "Till", or on `path` when `seed` has its own Loans. */
export async function openLoanTax(seed: readonly Statement[], path = EDIT, name = 'Edit loan') {
  const app = await openKeptApp(path, seed);
  await screen.findByRole('dialog', { name });
  await app.settle();
  const editor = () => within(screen.getByRole('dialog', { name }));
  const press = async (label: string | RegExp, role: 'button' | 'radio' = 'button') => {
    await app.user.click(editor().getByRole(role, { name: label }));
    await app.settle();
  };
  return {
    ...app,
    editor,
    press,
    type: async (label: string | RegExp, value: string) => {
      const field = editor().getByLabelText(label);
      await app.user.clear(field);
      if (value !== '') await app.user.type(field, value);
    },
    save: () => press(/^Save$/),
    pickBook: async (label: RegExp) => {
      await app.user.click(editor().getByRole('combobox', { name: /Book/ }));
      await app.user.click(await screen.findByRole('option', { name: label }));
      await app.settle();
    },
    taxField: (label = 'HST Amount') => editor().getByLabelText<HTMLInputElement>(label),
    start: async () =>
      (
        await app.query<Record<string, string | number | null>>(
          "SELECT amount, currency, occurred_on, tax_label, tax_amount FROM entries WHERE kind = 'loan-principal'",
        )
      )[0],
  };
}
