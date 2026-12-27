import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, CurrencyCode, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';

import { openKeptApp } from './kept-app';

export const CHANGED = (name: string) =>
  `Couldn't save ${name}. The loan changed meanwhile. Open it and make your change again.`;
export const GONE = (name: string) => `Couldn't save ${name}. Nothing was changed.`;
export const UNCHECKED = (name: string) =>
  `Couldn't check if ${name} was saved. Look at the loan before you change it again.`;
export const EARLIER = (name: string) =>
  `An earlier change to ${name} was not saved. Look at the loan before you change it again.`;
export const SAVED = 'Saved.';

/** Accounts in two currencies, so that the editor offers both. */
const TWO_CURRENCIES: readonly Statement[] = [
  accountStatement(testAccount({ id: 'acc-bank' as AccountId, name: 'Bank' })),
  accountStatement(
    testAccount({ id: 'acc-eur' as AccountId, name: 'Euro', currency: 'EUR' as CurrencyCode }),
  ),
];

/** A piece of the SQL that only the check of a Loan edit reads. */
export const EDIT_CHECK = 'FROM delete_markers WHERE id >= ?';

/** Another write on the Loan `l1`, as a second tab makes it. */
export const loanSet = (set: string): Statement => ({
  sql: `UPDATE loans SET ${set}, updated_at = updated_at + 1 WHERE id = 'l1'`,
});

/** A payment on `l1` that landed meanwhile. */
export const paid = (amount = 25000): Statement[] =>
  entrySeed([
    testEntry({
      id: 'pay-1' as EntryId,
      kind: 'loan-payment',
      loanId: 'l1',
      categoryId: 'cat-transport' as CategoryId,
      amount: amount as never,
      occurredOn: '2026-12-05' as CivilDate,
    }),
  ]);

/** The whole app with the editor of the Loan `l1` open. */
export async function openLoanEdit(seed: readonly Statement[], name = 'Car loan') {
  const app = await openKeptApp('/plan/loans/l1/edit', [...TWO_CURRENCIES, ...seed]);
  await screen.findByDisplayValue(name);
  await app.settle();
  const read = toast.getHistory().length;
  const editor = () => within(screen.getByRole('dialog', { name: 'Edit loan' }));
  const closed = () =>
    waitFor(() => {
      if (screen.queryByRole('dialog') !== null) throw new Error('A dialog is still open.');
    });
  return {
    ...app,
    editor,
    closed,
    /** Every toast since the editor opened, oldest first. */
    said: () =>
      toast
        .getHistory()
        .slice(read)
        .map((one) => ('title' in one && typeof one.title === 'string' ? one.title : ''))
        // The app's own notice of a kept change, which no editor says.
        .filter((text) => text !== 'Could not save your changes. Retrying…'),
    type: async (label: string, value: string) => {
      const field = editor().getByLabelText(label);
      await app.user.clear(field);
      await app.user.type(field, value);
    },
    save: async () => {
      await app.user.click(editor().getByRole('button', { name: /^Save$/ }));
      await app.settle();
    },
    /** Leaves the editor, and what was typed in it. */
    close: async () => {
      await app.user.click(editor().getByRole('button', { name: /^Cancel$/ }));
      const ask = await screen.findByRole('dialog', { name: 'Discard changes?' });
      await app.user.click(within(ask).getByRole('button', { name: 'Discard' }));
      await closed();
    },
    reopen: async (stored: string) => {
      await app.go('/plan/loans/l1/edit');
      await screen.findByDisplayValue(stored);
      await app.settle();
    },
    loan: async () =>
      (
        await app.query<Record<string, string | number | null>>(
          `SELECT name, principal, currency, start_mode, sort_order FROM loans WHERE id = 'l1'`,
        )
      )[0],
    waiting: async () =>
      (
        await app.query<{ amount: number }>(
          `SELECT amount FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'`,
        )
      ).map((row) => row.amount),
  };
}
