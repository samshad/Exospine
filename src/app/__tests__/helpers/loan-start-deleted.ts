/** A Loan whose start row is deleted in its editor, with its Loan form open. */
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { bookSeed, entrySeed, testBook, testEntry, testLoan } from '@/db/testing';
import { type CategoryId, type CivilDate, type EntryId, type LoanId, utcMillis } from '@/domain';
import {
  type BoundFunctions,
  fireEvent,
  type queries,
  screen,
  within,
} from '@testing-library/react';

import { openKeptApp } from './kept-app';

/** The reason the Loan form gives while the start row is gone, under both locked fields. */
export const START_GONE =
  "An entry added later now comes first on this loan, so the amount and the start date can't be changed. Restore the loan's first entry from Recently Deleted. If you can't, delete the later entry and add it again on the loan page.";

type Queries = BoundFunctions<typeof queries>;

/** The Loan amount the form shows, typed in a field or read-only. */
export const shownAmount = (form: Queries) =>
  form.queryByLabelText<HTMLInputElement>('Loan amount')?.value ??
  form.getByTestId('loan-amount-readonly').textContent;

/** How locked the amount and the Start date are. Needs "More options" open. */
export const lockOf = (form: Queries) => ({
  amountField: form.queryByLabelText('Loan amount'),
  amount: form.queryByTestId('loan-amount-readonly')?.textContent ?? null,
  dateDisabled: [
    ...form.getByRole('group', { name: 'Start date' }).querySelectorAll('button, input'),
  ].every((control) => control.matches(':disabled')),
  reasons: form.queryAllByText(START_GONE).length,
});

export const lockedAt = (amount: string) => ({
  amountField: null,
  amount,
  dateDisabled: true,
  reasons: 2,
});

const loan = testLoan({
  id: 'l1' as LoanId,
  name: 'Car loan',
  direction: 'borrowed',
  principal: 115000 as never,
  bookId: testBook().id,
  startMode: 'none',
  accountId: null,
  countedCategoryId: 'cat-transport' as CategoryId,
});

const row = (id: string, over: Partial<ReturnType<typeof testEntry>>) =>
  testEntry({
    id: id as EntryId,
    title: loan.name,
    loanId: loan.id,
    bookId: loan.bookId,
    accountId: null,
    categoryId: null,
    ...over,
  });

/** Started Jan 10 with 1,150.00; 200.00 more on Mar 1; 100.00 paid on Apr 1. */
const seed = [
  ...bookSeed([testBook()]),
  ...createLoanStatements(
    loan,
    '2026-01-10' as CivilDate,
    () => 'start' as EntryId,
    utcMillis(Date.parse('2026-01-10T15:00:00Z')),
  ),
  ...entrySeed([
    row('more', {
      kind: 'loan-principal',
      direction: 'inflow',
      amount: 20000 as never,
      occurredOn: '2026-03-01' as CivilDate,
      createdAt: utcMillis(Date.parse('2026-03-01T15:00:00Z')),
    }),
    row('paid', {
      kind: 'loan-payment',
      direction: 'outflow',
      amount: 10000 as never,
      occurredOn: '2026-04-01' as CivilDate,
      categoryId: loan.countedCategoryId,
    }),
  ]),
];

/** Deletes the start row in its editor, then opens the Loan form with "More options" unfolded. */
export async function formWithoutStart() {
  const app = await openKeptApp('/entries/start', seed);
  const { user, settle } = app;
  const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
  await user.click(await within(editor).findByRole('button', { name: 'Delete' }));
  await settle();
  await app.go('/plan/loans/l1/edit');
  const form = await screen.findByRole('dialog', { name: 'Edit loan' });
  await within(form).findByDisplayValue('Car loan');
  await settle();
  await user.click(within(form).getByRole('button', { name: 'More options' }));
  const startDate = within(form).getByRole('group', { name: 'Start date' });
  return {
    app,
    lock: () => lockOf(within(form)),
    shown: () => ({
      amount: shownAmount(within(form)),
      onMarch1: startDate.textContent.includes('Mar 1, 2026'),
    }),
    type: async (label: string, value: string) => {
      const field = within(form).getByLabelText(label);
      await user.clear(field);
      await user.type(field, value);
    },
    pickStart: (value: string) => {
      const field = within(startDate).getByLabelText('Pick a date');
      fireEvent.change(field, { target: { value } });
    },
    /** Saves, and reads the Loan's own Principal and its Principal rows. */
    save: async () => {
      await user.click(within(form).getByRole('button', { name: /^Save$/ }));
      await settle();
      const loans = await app.query<{ principal: number }>(
        `SELECT principal FROM loans WHERE id = 'l1'`,
      );
      const rows = await app.query<{ id: string; amount: number; occurred_on: string }>(
        `SELECT id, amount, occurred_on FROM entries
         WHERE loan_id = 'l1' AND kind = 'loan-principal' ORDER BY occurred_on`,
      );
      return {
        principal: loans[0]?.principal,
        rows: rows.map((r) => [r.id, r.amount, r.occurred_on]),
      };
    },
  };
}
