import { type BudgetId, DEFAULT_ACCOUNT_ID, type Entry, type Loan } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LoanActionResult } from '../hooks/use-loan-actions';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { ENTRY_SELECT } from '../repositories/entry-columns';
import { getLoan } from '../repositories/loans-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { date, INSTALLMENTS, LOAN, TODAY } from './loan-action-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const { categoryId } = testEntry({});
/** "Not from my accounts": its payments carry the counted Category. */
const NO_ACCOUNT: Partial<Loan> = { countedCategoryId: categoryId };
/** The money came out of an Account: none of its rows has a Category. */
const FROM_ACCOUNT: Partial<Loan> = { startMode: 'account', accountId: DEFAULT_ACCOUNT_ID };
const payment = paid('row', 20000, { categoryId });
const waiting: Entry = {
  ...payment,
  status: 'scheduled',
  accountId: null,
  scheduleKind: 'upcoming',
  occurredOn: date('2027-01-10'),
  dueOn: date('2027-01-10'),
};
const forgiven = lent('row', 20000, { kind: 'loan-forgiveness', accountId: null, categoryId });
const OFFERED = { kind: 'refused', check: { kind: 'loan-refused' }, withoutLoan: true };
const RESTORED = { kind: 'restored' };

const setLoan = (app: LoanApp, set: string) =>
  app.storage.transaction([{ sql: `UPDATE loans SET ${set}`, params: [] }]);
const rowNow = (app: LoanApp, id = 'row') =>
  app.storage.query(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ?`, [id]);
const deleteLoan = (app: LoanApp) =>
  act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
const balance = (app: LoanApp) => getAccountBalanceOn(app.storage, DEFAULT_ACCOUNT_ID, TODAY);

/** The app with a Loan "Not from my accounts", whose start row has no Account. */
async function openNoAccount(rows: readonly Entry[], loan = NO_ACCOUNT) {
  const app = await openLoanApp(rows, loan);
  await app.storage.transaction([
    { sql: "UPDATE entries SET account_id = NULL WHERE id = 'start'", params: [] },
  ]);
  return app;
}

/** `row` is deleted, then its Loan is changed. */
async function changed(row: Entry, set: string, loan = NO_ACCOUNT) {
  const app = await openNoAccount([row], loan);
  const [before] = await rowNow(app);
  await app.remove(row);
  await setLoan(app, set);
  return { app, before };
}

/** The press on "Restore without loan"; the item is found first, as the open dialog has it. */
async function pressWithout(app: LoanApp, id = 'row') {
  const itemId = await app.binItem(id);
  return () => act(() => app.hooks.current.withoutLoan.mutateAsync(itemId));
}

/** 200.00 today with the Cash Account, for the app's own Loan actions. */
const input = {
  loanId: LOAN,
  seen: null,
  amount: 20000,
  date: TODAY,
  accountId: DEFAULT_ACCOUNT_ID,
};

/** The one row a Loan action of the app wrote. */
function writtenBy(result: LoanActionResult | { kind: 'refused' }): Entry {
  const row = result.kind === 'done' ? result.created[0] : undefined;
  if (row === undefined) throw new Error('nothing was written');
  return row;
}
const pay = async (app: LoanApp) =>
  writtenBy(
    await act(() => app.hooks.current.pay.mutateAsync({ ...input, today: TODAY, paying: null })),
  );
const lendMore = async (app: LoanApp) =>
  writtenBy(await act(() => app.hooks.current.lendMore.mutateAsync(input)));

/** Restore gives no choice, and a press all the same writes nothing. */
async function expectNoChoice(app: LoanApp, id = 'row') {
  const before = await app.stored();
  const outcome = await app.restoreOne(id);
  expect(outcome).toMatchObject({ kind: 'refused', check: { kind: 'loan-refused' } });
  expect(outcome).not.toHaveProperty('withoutLoan');
  expect(await (await pressWithout(app, id))()).toEqual(outcome);
  expect(await app.stored()).toEqual(before);
  expect(await app.bin()).toContain(id);
}

const CHANGES = [
  "currency = 'EUR'",
  "direction = 'borrowed'",
  "currency = 'EUR', direction = 'borrowed'",
];

describe('a deleted payment, written by the app, on a Loan "Not from my accounts" (#663)', () => {
  it.each(CHANGES)('comes back once without its Loan after %s', async (set) => {
    const app = await openNoAccount([]);
    const row = await pay(app);
    expect(row).toMatchObject({ categoryId, accountId: DEFAULT_ACCOUNT_ID });
    const [before] = await rowNow(app, row.id);
    expect(await balance(app)).toBe(20000);
    await app.remove(row);
    expect(await balance(app)).toBe(0);
    await setLoan(app, set);
    const loan = await getLoan(app.storage, LOAN);
    expect(await app.restoreOne(row.id)).toMatchObject(OFFERED);
    const press = await pressWithout(app, row.id);
    expect(await press()).toEqual(RESTORED);
    expect(await press()).toEqual({ kind: 'gone' });
    const { updated_at: _stamp, ...same } = before ?? {};
    expect(await rowNow(app, row.id)).toMatchObject([{ ...same, loan_id: null, kind: 'standard' }]);
    expect(await balance(app)).toBe(20000);
    expect(await getLoan(app.storage, LOAN)).toEqual(loan);
    expect(await app.bin()).toEqual([]);
  });
});

describe.each<[string, Partial<Loan>, (app: LoanApp) => Promise<Entry>]>([
  ['lend more row', FROM_ACCOUNT, lendMore],
  ['start row', FROM_ACCOUNT, () => Promise.resolve(lent('start', 100000))],
  ['payment on a Loan from an Account', FROM_ACCOUNT, pay],
])('a deleted %s has no Category, so it gets no choice', (_, loan, write) => {
  it.each(CHANGES)('and a press writes nothing after %s', async (set) => {
    const app = await openLoanApp([], loan);
    const row = await write(app);
    expect(await rowNow(app, row.id)).toMatchObject([
      { category_id: null, account_id: DEFAULT_ACCOUNT_ID, loan_id: LOAN },
    ]);
    await app.remove(row);
    await setLoan(app, set);
    await expectNoChoice(app, row.id);
  });
});

describe('a payment of 880.00 with 46.67 interest, deleted', () => {
  const loan = { ...FROM_ACCOUNT, interestCategoryId: categoryId };
  const dear = paid('row', 88000, {
    categoryId,
    loanInterestAmount: 4667 as Entry['loanInterestAmount'],
  });
  const left = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;

  it('comes back without its Loan with no interest and with its Category', async () => {
    const app = await openLoanApp([dear], loan);
    await app.remove(dear);
    await setLoan(app, "currency = 'EUR'");
    expect(await app.restoreOne('row')).toMatchObject(OFFERED);
    expect(await (await pressWithout(app))()).toEqual(RESTORED);
    expect(await rowNow(app)).toMatchObject([
      { loan_id: null, loan_interest_amount: null, category_id: categoryId },
    ]);
  });

  it('raises what is left by 833.33, which a restore takes again', async () => {
    const app = await openLoanApp([dear], loan);
    const [before] = await rowNow(app);
    expect(await left(app)).toBe(16667);
    await app.remove(dear);
    expect(await left(app)).toBe(100000);
    expect(await app.restoreOne('row')).toEqual(RESTORED);
    const { updated_at: _stamp, ...same } = before ?? {};
    expect(await rowNow(app)).toMatchObject([same]);
    expect(await left(app)).toBe(16667);
  });

  it.each([
    [85000, 'restored', 1667],
    [80000, 'refused', 80000],
  ])('with %i left is %s', async (rest, kind, after) => {
    const app = await openLoanApp([dear], loan);
    await app.remove(dear);
    await app.add(paid('other', 100000 - rest));
    expect((await app.restoreOne('row')).kind).toBe(kind);
    expect(await left(app)).toBe(after);
  });
});

describe('the choice is not offered, and a press writes nothing', () => {
  it.each<[string, Entry, string, Partial<Loan>]>([
    ['a waiting Installment', waiting, "currency = 'EUR'", { ...INSTALLMENTS, ...NO_ACCOUNT }],
    ['a forgiven row', forgiven, "currency = 'EUR'", NO_ACCOUNT],
    ['an archived Loan', payment, 'is_archived = 1', NO_ACCOUNT],
  ])('for %s', async (_, row, set, loan) => {
    const { app } = await changed(row, set, loan);
    await expectNoChoice(app);
  });
});

describe('a row whose Budget is in Recently Deleted too', () => {
  it('does not get the choice, and a press writes nothing', async () => {
    const budgetId = 'bud' as BudgetId;
    const app = await openNoAccount([]);
    await app.storage.transaction([budgetStatement(testBudget({ id: budgetId, kind: 'manual' }))]);
    const row = { ...payment, manualBudgetId: budgetId };
    await app.add(row);
    await app.remove(row);
    await act(() => app.hooks.current.deleteBudget.mutateAsync({ budgetId }));
    await setLoan(app, "currency = 'EUR'");
    expect(await app.bin()).toEqual([budgetId, 'row']);
    await expectNoChoice(app);
  });
});

describe('a row whose Account is closed', () => {
  const close = (app: LoanApp) =>
    app.storage.transaction([{ sql: 'UPDATE accounts SET is_closed = 1', params: [] }]);

  it('does not get the choice, and gets it once the Account is open again', async () => {
    const { app } = await changed(payment, "currency = 'EUR'");
    await close(app);
    const outcome = await app.restoreOne('row');
    expect(outcome).toMatchObject({ kind: 'refused', check: { kind: 'loan-refused' } });
    expect(outcome).not.toHaveProperty('withoutLoan');
    await app.storage.transaction([{ sql: 'UPDATE accounts SET is_closed = 0', params: [] }]);
    expect(await app.restoreOne('row')).toMatchObject(OFFERED);
  });

  it('stays as it is when the Account is closed between the dialog and the press', async () => {
    const { app } = await changed(payment, "currency = 'EUR'");
    expect(await app.restoreOne('row')).toMatchObject(OFFERED);
    const press = await pressWithout(app);
    await close(app);
    const before = await app.stored();
    const outcome = await press();
    expect(outcome).toMatchObject({ kind: 'refused', check: { kind: 'loan-refused' } });
    expect(outcome).not.toHaveProperty('withoutLoan');
    expect(await app.stored()).toEqual(before);
  });
});

describe('what changed between the dialog and the press', () => {
  it('comes back with its Loan when the Loan is changed back', async () => {
    const { app, before } = await changed(payment, "currency = 'EUR'");
    const press = await pressWithout(app);
    await setLoan(app, "currency = 'CAD'");
    expect(await press()).toEqual(RESTORED);
    expect(await rowNow(app)).toMatchObject([{ loan_id: before?.loan_id, kind: 'loan-payment' }]);
  });

  it('comes back alone when the Loan is deleted, which stays in Recently Deleted', async () => {
    const { app } = await changed(payment, "currency = 'EUR'");
    const press = await pressWithout(app);
    await deleteLoan(app);
    expect(await press()).toEqual(RESTORED);
    expect(await rowNow(app)).toMatchObject([{ loan_id: null, kind: 'standard' }]);
    expect(await app.bin()).toEqual([LOAN]);
  });
});

describe('when storage refuses the write', () => {
  async function kept() {
    const { app } = await changed(payment, "currency = 'EUR'");
    const works = app.storage.transaction.bind(app.storage);
    const press = await pressWithout(app);
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(press()).rejects.toThrow('Not saved yet');
    expect(await app.entries()).toEqual(['start']);
    const recover = async () => {
      app.storage.transaction = works;
      await act(() => app.tracker.flush());
    };
    return { app, press, works, recover };
  }

  it('comes back once after a second press, also when the Loan is changed back meanwhile', async () => {
    const { app, press, works, recover } = await kept();
    await expect(press()).rejects.toThrow('Not saved yet');
    await works([{ sql: "UPDATE loans SET currency = 'CAD'", params: [] }]);
    await recover();
    expect(await rowNow(app)).toMatchObject([{ loan_id: null, kind: 'standard' }]);
    expect(await app.bin()).toEqual([]);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });

  it('stays gone when it is deleted forever before the retry', async () => {
    const { app, works, recover } = await kept();
    await works([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await recover();
    expect(await app.entries()).toEqual(['start']);
  });

  it('stays in Recently Deleted and counts as lost after "Use here" in another tab', async () => {
    const { app } = await kept();
    await app.handOver();
    expect(await app.bin()).toEqual(['row']);
    expect(app.countedUnsaved()).toBe(1);
  });
});
