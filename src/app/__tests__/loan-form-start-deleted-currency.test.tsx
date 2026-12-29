/** A new currency while the start row is deleted: the number the form shows is the one stored. */
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
  testLoan,
} from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type LoanId,
  utcMillis,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** Open Accounts in these give the form its currency pills. */
const pills = (['CAD', 'JPY', 'USD'] as const).map((code) =>
  accountStatement(
    testAccount({ id: `acc-${code}` as AccountId, name: code, currency: code as CurrencyCode }),
  ),
);

/**
 * A Loan started with `started` whose start row is deleted; `more`, borrowed on Mar 1, is what is
 * left. No payment, so the currency is not locked. Saves it after picking the currency `to`.
 */
async function saveAs(from: string, started: number, more: number, to: string) {
  const loan = testLoan({
    id: 'l1' as LoanId,
    name: 'Car loan',
    direction: 'borrowed',
    principal: started as never,
    currency: from as CurrencyCode,
    bookId: testBook().id,
    countedCategoryId: 'cat-transport' as CategoryId,
  });
  const app = await openKeptApp('/plan/loans/l1/edit', [
    ...bookSeed([testBook()]),
    ...pills,
    ...createLoanStatements(
      loan,
      '2026-01-10' as CivilDate,
      () => 'start' as EntryId,
      utcMillis(Date.parse('2026-01-10T15:00:00Z')),
    ),
    { sql: "DELETE FROM entries WHERE id = 'start'", params: [] },
    ...entrySeed([
      testEntry({
        id: 'more' as EntryId,
        title: loan.name,
        loanId: loan.id,
        bookId: loan.bookId,
        accountId: null,
        categoryId: null,
        currency: loan.currency,
        kind: 'loan-principal',
        direction: 'inflow',
        amount: more as never,
        occurredOn: '2026-03-01' as CivilDate,
        createdAt: utcMillis(Date.parse('2026-03-01T15:00:00Z')),
      }),
    ]),
  ]);
  const form = await screen.findByRole('dialog', { name: 'Edit loan' });
  await within(form).findByDisplayValue('Car loan');
  await app.settle();
  const stored = async () => ({
    entries: await app.query("SELECT * FROM entries WHERE loan_id = 'l1' ORDER BY id"),
    loans: await app.query("SELECT * FROM loans WHERE id = 'l1'"),
  });
  const before = await stored();
  await app.user.click(within(form).getByRole('radio', { name: to }));
  const save = within(form).getByRole<HTMLButtonElement>('button', { name: /^Save$/ });
  await app.user.click(save);
  await app.settle();
  const rows = await app.query<{ id: string; amount: number; currency: string }>(
    `SELECT id, amount, currency FROM entries
     WHERE loan_id = 'l1' AND kind = 'loan-principal'`,
  );
  return { rows, save, form, before, after: await stored() };
}

describe('a new currency while the start row is deleted', () => {
  // 200 yen is not 200.00 dollars as stored: the save would change the locked amount.
  it('refuses the change from yen to dollars and writes nothing', async () => {
    const { rows, form, before, after } = await saveAs('JPY', 1150, 200, 'CAD');
    expect(
      await screen.findByText(
        "Couldn't save Car loan. An entry added later now comes first on this loan, so the loan amount and the start date can't be changed.",
      ),
    ).toBeInTheDocument();
    expect(within(form).queryByLabelText('Loan amount')).toBeNull();
    expect(rows).toEqual([{ id: 'more', amount: 200, currency: 'JPY' }]);
    expect(after).toEqual(before);
  }, 60_000);

  // An amount with cents is no yen amount: the form blocks Save.
  it('stores nothing from dollars to yen', async () => {
    const { rows, save } = await saveAs('USD', 115000, 20000, 'JPY');
    expect(save.disabled).toBe(true);
    expect(rows).toEqual([{ id: 'more', amount: 20000, currency: 'USD' }]);
  }, 60_000);
});
