/** Undo of closing an Account whose waiting Installments were stopped: a Loan that changed since keeps them out. */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { single } from './delete-trim-setup';
import { LOAN } from './loan-action-setup';
import {
  account,
  closedAccount,
  idsOf,
  LOAN_2,
  more500 as more,
  ON_ACCOUNT,
  other,
  outcome,
  planWith,
  respread,
  secondLoan,
  wait,
  waitingRows,
} from './undo-close-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const sql = (text: string) => (app: LoanApp) => app.storage.transaction([{ sql: text }]);
/** Stored with the time of now, like a real save. */
const pay = (cents: number) => (app: LoanApp) =>
  app
    .add(paid('late', cents))
    .then(() =>
      sql(`UPDATE entries SET updated_at = ${String(Date.now())} WHERE id = 'late'`)(app),
    );
/** 500.00 lent on top, and one plan of 4 Installments over all 1,500.00. */
const planOf1500 = planWith(more);

describe('nothing changed since the close', () => {
  it.each([
    ['an ordinary Loan', undefined, 100000],
    ['a Loan already settled', (app: LoanApp) => app.add(paid('all', 100000)), 100000],
    ['a Loan already archived', sql('UPDATE loans SET is_archived = 1'), 100000],
    [
      'a Loan that had two plans already',
      (app: LoanApp) =>
        app.add(
          loanRow('extra', LOAN, 'loan-payment', 100000, {
            status: 'scheduled',
            direction: 'inflow',
            accountId: account.id,
          }),
        ),
      200000,
    ],
  ])('puts every stopped Installment back: %s', async (_, prepare, waitingSum) => {
    const { app, old, groupId, undoClose } = await closedAccount(prepare ? { prepare } : {});
    expect(await waitingRows(app)).toEqual([]);
    await undoClose();
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: idsOf(old),
      waitingSum,
      bin: [],
    });
  });

  it('opens an Account whose close stopped nothing', async () => {
    const { app, old, groupId, undoClose } = await closedAccount({
      choose: () => ({ kind: 'move', accountId: other.id }),
    });
    await undoClose();
    expect(await outcome(app, groupId)).toMatchObject({ closed: false, waiting: idsOf(old) });
    expect((await waitingRows(app)).map((row) => row.accountId)).toEqual(old.map(() => account.id));
  });

  it('puts stopped and moved Installments of one Loan back in one press', async () => {
    const { app, old, groupId, undoClose } = await closedAccount({
      choose: (_, index) =>
        index === 0 ? { kind: 'move', accountId: other.id } : { kind: 'stop' },
    });
    await undoClose();
    expect(await outcome(app, groupId)).toMatchObject({ waiting: idsOf(old), bin: [] });
    expect(await app.storage.query('SELECT account_id FROM loans')).toEqual([
      { account_id: account.id },
    ]);
  });
});

describe('the Loan changed since the close', () => {
  it('leaves the old Installments out after a Respread', async () => {
    const { app, old, groupId, undoClose } = await closedAccount();
    await respread(app);
    const live = await waitingRows(app);
    expect(live).toHaveLength(4);
    await undoClose();
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: idsOf(live),
      waitingSum: 100000,
      bin: idsOf(old),
    });
  });

  it.each<[string, (app: LoanApp) => Promise<unknown>]>([
    ['archived', (app) => act(() => app.hooks.current.archive.mutateAsync(LOAN))],
    ['paid off', pay(100000)],
    [
      'in another currency',
      (app) => sql(`UPDATE loans SET currency = 'USD', updated_at = ${String(Date.now())}`)(app),
    ],
    [
      'on the other side',
      (app) =>
        sql(`UPDATE loans SET direction = 'borrowed', updated_at = ${String(Date.now())}`)(app),
    ],
  ])('leaves the old Installments out: %s', async (_, change) => {
    const { app, old, groupId, undoClose } = await closedAccount();
    wait();
    await change(app);
    await undoClose();
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: [],
      waitingSum: 0,
      bin: idsOf(old),
    });
  });

  it('leaves them out when a deleted "lend more" row left nothing to pay', async () => {
    const { app, old, groupId, undoClose } = await closedAccount({
      prepare: (opened) => opened.add(more, paid('most', 100000)),
    });
    wait();
    await app.removeAs('later', more);
    await undoClose();
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: [],
      waitingSum: 0,
      bin: idsOf(old),
    });
  });

  // The close took the Installments out before the delete, so the delete found none to trim.
  // So the Undo trims them, as the delete does in the next test.
  it('puts back only what is left when a deleted "lend more" row left less than they ask for', async () => {
    const { app, old, groupId, undoClose } = await closedAccount({ prepare: planOf1500 });
    expect(old).toHaveLength(4);
    await single(app, more);
    expect(await undoClose()).toEqual({ stayed: 1 });
    expect((await waitingRows(app)).map((row) => row.amount)).toEqual([37500, 37500, 25000]);
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: idsOf(old.slice(0, 3)),
      waitingSum: 100000,
      bin: idsOf(old.slice(3)),
    });
  });

  it('leaves 1,000.00 waiting when that row is deleted and no Account was closed', async () => {
    const app = await openLoanApp([], ON_ACCOUNT);
    await planOf1500(app);
    const old = await waitingRows(app);
    expect(old).toHaveLength(4);
    await single(app, more);
    expect(await app.bin()).toEqual(['more']);
    expect(await waitingRows(app)).toEqual([
      old[0],
      old[1],
      { ...old[2], amount: 25000, updatedAt: Date.now() },
    ]);
  });

  it('holds back only the changed one of two Loans; Primary and a moved Loan come back', async () => {
    const { app, old, groupId, undoClose } = await closedAccount({
      primary: true,
      prepare: secondLoan,
      choose: (row, index) =>
        row.loanId === LOAN_2 && index % 2 === 0
          ? { kind: 'move', accountId: other.id }
          : { kind: 'stop' },
    });
    await sql(
      `INSERT OR REPLACE INTO device_preferences (key, value) VALUES ('primaryAccountId', 'default')`,
    )(app);
    await respread(app);
    const live = (await waitingRows(app)).filter((row) => row.loanId === LOAN);
    await undoClose();
    const back = old.filter((row) => row.loanId === LOAN_2);
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: idsOf([...live, ...back]),
      waitingSum: 200000,
      bin: idsOf(old.filter((row) => row.loanId === LOAN)),
    });
    expect(
      await app.storage.query(
        `SELECT value FROM device_preferences WHERE key = 'primaryAccountId'`,
      ),
    ).toEqual([{ value: account.id }]);
    expect(await app.storage.query('SELECT DISTINCT account_id FROM loans')).toEqual([
      { account_id: account.id },
    ]);
  });

  it('opens the Account when the Loan is in Recently Deleted', async () => {
    const { app, old, groupId, undoClose } = await closedAccount();
    wait();
    const gone = await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    expect(gone.kind).toBe('deleted');
    expect(await undoClose()).toEqual({ stayed: 4 });
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: [],
      waitingSum: 0,
      bin: idsOf(old),
    });
    expect(await app.restoreOne(old[0]?.id ?? '')).toMatchObject({
      check: { kind: 'loan-in-recently-deleted' },
    });
  });

  it('opens the Account when the Loan is gone', async () => {
    const { app, old, groupId, undoClose } = await closedAccount();
    wait();
    await sql('DELETE FROM entries')(app);
    await sql('DELETE FROM loans')(app);
    await undoClose();
    expect(await outcome(app, groupId)).toMatchObject({ closed: false, bin: idsOf(old) });
  });
});
