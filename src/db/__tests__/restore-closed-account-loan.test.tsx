import { seedSaved } from '@/test/seed-saved';
import { type AccountId, DEFAULT_ACCOUNT_ID, type Entry } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { testEntry } from '../testing/entry-fixture';
import { LOAN } from './loan-action-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const CLOSED = 'old' as AccountId;
const LOAN_FIRST = {
  kind: 'refused',
  check: { kind: 'parent-in-recently-deleted', parent: 'loan' },
};
const ASKS_ACCOUNT = { kind: 'refused', check: { kind: 'account-closed' } };
const NO_OPEN_ACCOUNT = { kind: 'refused', check: { kind: 'no-open-account' } };

const remaining = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;
const deleteLoan = (app: LoanApp) =>
  act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
const accountOf = (app: LoanApp, id: string) =>
  app.storage.query('SELECT account_id AS account FROM entries WHERE id = ?', [id]);
const closeDefault = (app: LoanApp) =>
  app.tracker.write('entry:close', [
    { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [DEFAULT_ACCOUNT_ID] },
  ]);

/** A Loan of 1,000.00 with `row` in Recently Deleted; the Account "Old" is closed. */
async function deletedRow(row: Entry) {
  const app = await openLoanApp([]);
  await seedSaved(
    app.tracker.write('recently-deleted:test', [
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, is_closed, created_at, updated_at)
        VALUES (?, 'Old', 'checking', 'CAD', 1, 0, 0)`,
        params: [CLOSED],
      },
    ]),
  );
  await app.add(row);
  await app.remove(row);
  return app;
}

/** A payment on the closed Account, and its Loan, both in Recently Deleted. */
async function bothDeleted(cents: number, over: Partial<Entry> = {}) {
  const app = await deletedRow(paid('pay', cents, { accountId: CLOSED, ...over }));
  expect(await deleteLoan(app)).toMatchObject({ kind: 'deleted' });
  expect(await app.entries()).toEqual([]);
  return app;
}

/** The Restore with an Account picked in the dialog. */
async function pickAccount(app: LoanApp, id: string) {
  const itemId = await app.binItem(id);
  return act(() =>
    app.hooks.current.restoreItem.mutateAsync({ itemId, targetAccountId: DEFAULT_ACCOUNT_ID }),
  );
}

describe('a payment on a closed Account whose Loan is in Recently Deleted', () => {
  it.each([60000, 140000])('of %s cents is refused, and nothing is written', async (cents) => {
    const app = await bothDeleted(cents);
    const before = await app.stored();
    expect(await app.restoreOne('pay')).toEqual(LOAN_FIRST);
    expect(await pickAccount(app, 'pay')).toEqual(LOAN_FIRST);
    expect(await app.stored()).toEqual(before);
  });

  it('asks for the Account once the Loan is back, and comes back on the open one', async () => {
    const app = await bothDeleted(60000);
    expect(await app.restoreOne('pay')).toEqual(LOAN_FIRST);
    expect(await app.restoreOne(LOAN)).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('pay')).toMatchObject(ASKS_ACCOUNT);
    expect(await pickAccount(app, 'pay')).toEqual({ kind: 'restored' });
    expect(await accountOf(app, 'pay')).toEqual([{ account: DEFAULT_ACCOUNT_ID }]);
    expect(await remaining(app)).toBe(40000);
    expect(await app.bin()).toEqual([]);
  });

  it('is refused with the reason of the Loan when it no longer fits the Loan that is back', async () => {
    const app = await bothDeleted(140000);
    expect(await app.restoreOne('pay')).toEqual(LOAN_FIRST);
    expect(await app.restoreOne(LOAN)).toEqual({ kind: 'restored' });
    const before = await app.stored();
    const tooMuch = { kind: 'refused', check: { kind: 'loan-refused', reason: 'above-limit' } };
    expect(await app.restoreOne('pay')).toEqual(tooMuch);
    expect(await pickAccount(app, 'pay')).toEqual(tooMuch);
    expect(await app.stored()).toEqual(before);
  });

  it('is skipped and counted by Restore all', async () => {
    const app = await bothDeleted(60000);
    const before = await app.stored();
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 1 });
    expect(await app.stored()).toEqual(before);
  });

  it('is refused when the Loan is deleted while the Account dialog is open', async () => {
    const app = await deletedRow(paid('pay', 60000, { accountId: CLOSED }));
    expect(await app.restoreOne('pay')).toMatchObject(ASKS_ACCOUNT);
    await deleteLoan(app);
    const before = await app.stored();
    expect(await pickAccount(app, 'pay')).toEqual(LOAN_FIRST);
    expect(await app.stored()).toEqual(before);
  });

  it('comes back once when storage refuses the Restore and then recovers', async () => {
    const app = await bothDeleted(60000);
    expect(await app.restoreOne('pay')).toEqual(LOAN_FIRST);
    await app.restoreOne(LOAN);
    const before = await app.stored();
    const works = app.storage.transaction.bind(app.storage);
    let landed = 0;
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(pickAccount(app, 'pay')).rejects.toThrow('Not saved yet');
    expect(await app.stored()).toEqual(before);
    app.storage.transaction = (statements) => {
      landed += 1;
      return works(statements);
    };
    await act(() => app.tracker.flush());
    await act(() => app.tracker.flush());
    expect(landed).toBe(1);
    expect(await app.entries()).toEqual(['pay', 'start']);
    expect(await accountOf(app, 'pay')).toEqual([{ account: DEFAULT_ACCOUNT_ID }]);
    expect(await remaining(app)).toBe(40000);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });
});

describe('what stays as it was', () => {
  it('a payment on an open Account still gets the choice "Restore both"', async () => {
    const app = await bothDeleted(60000, { accountId: DEFAULT_ACCOUNT_ID });
    expect(await app.restoreOne('pay')).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-in-recently-deleted' },
    });
    expect(await app.restoreBoth('loan', 'pay')).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['pay', 'start']);
  });

  it('an Entry without a Loan on a closed Account asks for the Account', async () => {
    const app = await deletedRow(testEntry({ id: 'groceries' as never, accountId: CLOSED }));
    await deleteLoan(app);
    expect(await app.restoreOne('groceries')).toMatchObject(ASKS_ACCOUNT);
    expect(await pickAccount(app, 'groceries')).toEqual({ kind: 'restored' });
    expect(await accountOf(app, 'groceries')).toEqual([{ account: DEFAULT_ACCOUNT_ID }]);
  });

  it('a payment says that no Account is open before it names the Loan', async () => {
    const app = await bothDeleted(60000);
    await closeDefault(app);
    expect(await app.restoreOne('pay')).toEqual(NO_OPEN_ACCOUNT);
  });

  it('a balance correction on a closed Account never moves', async () => {
    const row = testEntry({
      id: 'fix' as never,
      kind: 'balance-correction',
      accountId: CLOSED,
      categoryId: null,
      subcategoryId: null,
    });
    const app = await deletedRow(row);
    await deleteLoan(app);
    expect(await app.restoreOne('fix')).toEqual(NO_OPEN_ACCOUNT);
  });
});
