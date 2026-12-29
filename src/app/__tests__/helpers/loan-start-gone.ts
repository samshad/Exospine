/** Loan `l1` whose start entry may be deleted, the app over it, and what its Edit loan form shows. */
import type { Statement } from '@/db';
import type { DbClient } from '@/db/client/db-client';
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import {
  bookSeed,
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  testBook,
  testEntry,
  testLoan,
} from '@/db/testing';
import {
  type CategoryId,
  type CivilDate,
  type Entry,
  type EntryId,
  type Loan,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { account } from './bin-app';
import { memoryStart, ONBOARDED, renderApp } from './render-app';

export const START_GONE_TEXT =
  "An entry added later now comes first on this loan, so the amount and the start date can't be changed. Restore the loan's first entry from Recently Deleted. If you can't, delete the later entry and add it again on the loan page.";

export const FROM_ACCOUNT: Partial<Loan> = {
  startMode: 'account',
  accountId: 'acc-bank' as Loan['accountId'],
};

/** Borrowed 1,150.00 on Jan 10, 200.00 more on Mar 1, 100.00 paid back on Apr 1. */
export function carLoan(over: Partial<Loan> = {}): Statement[] {
  const loan = testLoan({
    id: 'l1' as LoanId,
    name: 'Car loan',
    direction: 'borrowed',
    principal: 115000 as MinorUnits,
    bookId: testBook().id,
    startMode: 'none',
    accountId: null,
    countedCategoryId: 'cat-transport' as CategoryId,
    ...over,
  });
  const row = (id: string, on: string, more: Partial<Entry>) =>
    testEntry({
      id: id as EntryId,
      title: loan.name,
      loanId: loan.id,
      bookId: loan.bookId,
      accountId: loan.accountId,
      categoryId: null,
      occurredOn: on as CivilDate,
      createdAt: utcMillis(Date.parse(`${on}T15:00:00Z`)),
      ...more,
    });
  return [
    account('acc-bank', 'Bank'),
    ...bookSeed([testBook()]),
    ...createLoanStatements(
      loan,
      '2026-01-10' as CivilDate,
      () => 'start' as EntryId,
      utcMillis(Date.parse('2026-01-10T15:00:00Z')),
    ),
    ...entrySeed([
      row('more', '2026-03-01', {
        kind: 'loan-principal',
        direction: 'inflow',
        amount: 20000 as MinorUnits,
      }),
      row('paid', '2026-04-01', {
        kind: 'loan-payment',
        direction: 'outflow',
        amount: 10000 as MinorUnits,
        categoryId: loan.countedCategoryId,
      }),
    ]),
  ];
}

/** The app at `path`; `reload` remounts it. `tap` wraps the client first; `query` stays unwrapped. */
export async function openStored(
  path: string,
  seed: readonly Statement[],
  tap?: (client: DbClient) => void,
) {
  const client = await createMemoryClient();
  const query = client.query.bind(client);
  tap?.(client);
  const storage = createMemoryStorage();
  const mount = (at: string, statements: readonly Statement[]) =>
    renderApp({
      path: at,
      start: memoryStart(statements, storage, () => Promise.resolve(client)),
    });
  let view = mount(path, [...ONBOARDED, ...seed]);
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 150)));
  return {
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    settle,
    query,
    /** Written past the app, as a second tab writes; then the person comes back to this one. */
    elsewhere: async (...statements: Statement[]) => {
      await client.transaction(statements);
      act(() => {
        window.dispatchEvent(new Event('visibilitychange'));
      });
      await settle();
    },
    go: async (to: string | -1) => {
      await act(async () => {
        await (to === -1 ? view.router.navigate(-1) : view.router.navigate(to));
      });
      await settle();
    },
    reload: (at: string) => {
      view.unmount();
      view = mount(at, []);
    },
  };
}

export type App = Awaited<ReturnType<typeof openStored>>;

/** Deletes an entry in the editor that the Entries screen opens. */
export async function deleteInEntries(app: App, id: string) {
  await app.go(`/entries/${id}`);
  const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
  await app.user.click(await within(editor).findByRole('button', { name: 'Delete' }));
  await app.settle();
}

/** The app with the start entry of the Loan already deleted in Entries. */
export async function openWithoutStart(over: Partial<Loan> = {}) {
  const app = await openStored('/entries', carLoan(over));
  await deleteInEntries(app, 'start');
  return app;
}

/** The row of Recently Deleted that shows `amount`. */
export async function binRow(app: App, amount: string) {
  await app.go('/settings/recently-deleted');
  const rows = await screen.findAllByRole('listitem', { name: 'Car loan' });
  const found = rows.filter((row) => row.textContent.includes(amount));
  expect(found).toHaveLength(1);
  const [row] = found;
  if (row === undefined) throw new Error('No such row in Recently Deleted.');
  return within(row);
}

export async function restoreFromBin(app: App, amount: string) {
  await app.user.click((await binRow(app, amount)).getByRole('button', { name: 'Restore' }));
  await app.settle();
}

/** The Edit loan form that is open now, with "More options" unfolded. */
export async function readForm(app: App, name = 'Car loan') {
  const dialog = await screen.findByRole('dialog', { name: 'Edit loan' });
  await within(dialog).findByDisplayValue(name);
  await app.settle();
  const form = within(dialog);
  await app.user.click(form.getByRole('button', { name: 'More options' }));
  const startDate = () => form.getByRole('group', { name: 'Start date' });
  const amountInput = () => form.queryByRole<HTMLInputElement>('textbox', { name: 'Loan amount' });
  return {
    form,
    startDate,
    amountInput,
    locked: () => form.queryByTestId('loan-amount-readonly'),
    dateInput: () => within(startDate()).getByLabelText<HTMLInputElement>('Pick a date'),
    reasons: () => form.queryAllByText(START_GONE_TEXT),
    type: async (label: string, value: string) => {
      const field = form.getByLabelText(label);
      await app.user.clear(field);
      await app.user.type(field, value);
    },
    save: async () => {
      await app.user.click(form.getByRole('button', { name: /^Save$/ }));
      await app.settle();
    },
  };
}

export async function openForm(app: App, name = 'Car loan') {
  await app.go('/plan/loans/l1/edit');
  return readForm(app, name);
}

type Form = Awaited<ReturnType<typeof readForm>>;

const follows = (a: Node, b: Node) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** 200.00 and March 1, both locked, with the reason by the amount and by the Start date. */
export function expectLockedAtMarch(form: Form) {
  const locked = form.locked();
  if (locked === null) throw new Error('The amount is not locked.');
  expect(locked).toHaveTextContent('200.00');
  expect(form.amountInput()).toBeNull();
  expect(form.startDate()).toHaveTextContent('Mar 1, 2026');
  expect(form.dateInput()).toBeDisabled();
  const reasons = form.reasons();
  expect(reasons).toHaveLength(2);
  const [byAmount, byDate] = reasons as [HTMLElement, HTMLElement];
  const more = form.form.getByRole('button', { name: 'More options' });
  expect(follows(locked, byAmount)).toBe(true);
  expect(follows(byAmount, more)).toBe(true);
  expect(follows(form.startDate(), byDate)).toBe(true);
}

/** 1,150.00 (or `amount`) on January 10, both editable, and no reason line. */
export function expectOpenAtJanuary(form: Form, amount = '1150.00') {
  expect(form.locked()).toBeNull();
  expect(form.amountInput()).toBeEnabled();
  expect(form.amountInput()?.value.replaceAll(',', '')).toBe(amount);
  expect(form.startDate()).toHaveTextContent('Jan 10, 2026');
  expect(form.dateInput()).toBeEnabled();
  expect(form.reasons()).toEqual([]);
}

/** The Loan and every entry as stored, with their stamps. */
export const storedLoan = async (app: App) => ({
  loans: await app.query(`SELECT name, principal, updated_at FROM loans WHERE id = 'l1'`),
  rows: await app.query(
    `SELECT id, amount, occurred_on, updated_at FROM entries WHERE loan_id = 'l1' ORDER BY id`,
  ),
});

/** The Principal and the Principal rows as `[id, amount, date]`. */
export async function principals(app: App) {
  const [loan] = await app.query<{ principal: number }>(
    `SELECT principal FROM loans WHERE id = 'l1'`,
  );
  const rows = await app.query<{ id: string; amount: number; occurred_on: string }>(
    `SELECT id, amount, occurred_on FROM entries
     WHERE loan_id = 'l1' AND kind = 'loan-principal' ORDER BY occurred_on`,
  );
  return {
    principal: loan?.principal,
    rows: rows.map((r) => [r.id, r.amount, r.occurred_on]),
  };
}
