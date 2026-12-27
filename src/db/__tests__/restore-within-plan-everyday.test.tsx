/** Restore and Undo as people use them, beside the payment plan of a Loan (#663, L110, L177). */
import type { Entry } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listUnusedLoanEntries } from '../repositories/loan-delete-repository';
import { getLoan } from '../repositories/loans-repository';
import { accountStatement } from '../testing/account-fixture';
import { loanRow } from '../testing/loan-fixture';
import { beatenRows, bulk, single, undo } from './delete-trim-setup';
import { LOAN } from './loan-action-setup';
import {
  account,
  closedAccount,
  LOAN_2,
  more500,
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

const amounts = async (app: LoanApp, loanId = LOAN) =>
  (await waitingRows(app)).filter((row) => row.loanId === loanId).map((row) => row.amount);
const left = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;
/** Every Entry of the Loan in all its fields but the stamp that each write moves on. */
const rowsOf = async (app: LoanApp) =>
  (await listUnusedLoanEntries(app.storage, LOAN))
    .map((row) => ({ ...row, updatedAt: 0 }))
    .sort((a, b) => a.id.localeCompare(b.id));

const one = paid('one', 20000);
const two = paid('two', 10000);

describe('nothing else happened since the delete', () => {
  /** 1,000.00 lent, 300.00 paid back, 700.00 planned. */
  const planned = async () => {
    const app = await openLoanApp([one, two], ON_ACCOUNT);
    await app.storage.transaction([accountStatement(account)]);
    await respread(app);
    return { app, before: await rowsOf(app), plan: await waitingRows(app) };
  };
  const sameAgain = async (app: LoanApp, before: Awaited<ReturnType<typeof rowsOf>>) => {
    expect(await rowsOf(app)).toEqual(before);
    expect(await app.bin()).toEqual([]);
    expect(await beatenRows(app)).toEqual([]);
  };

  it('Undo of a deleted payment', async () => {
    const { app, before } = await planned();
    await undo(app, await single(app, one));
    await sameAgain(app, before);
  });

  it('"Restore all" of two deleted payments', async () => {
    const { app, before } = await planned();
    const groupId = await bulk(app, one, two);
    wait();
    expect(await act(() => app.hooks.current.restoreAll.mutateAsync(groupId))).toEqual({
      restored: 2,
      kept: 0,
    });
    await sameAgain(app, before);
  });

  it('Restore of each deleted Installment', async () => {
    const { app, before, plan } = await planned();
    expect(plan.length).toBeGreaterThan(1);
    for (const row of plan) {
      const [now] = (await waitingRows(app)).filter(({ id }) => id === row.id);
      if (now === undefined) throw new Error('not waiting');
      await single(app, now);
      wait();
      expect(await app.restoreOne(row.id)).toEqual({ kind: 'restored' });
      await sameAgain(app, before);
    }
  });

  it('Undo of closing the Account, one Installment moved', async () => {
    let before: Awaited<ReturnType<typeof rowsOf>> = [];
    const { app, undoClose } = await closedAccount({
      prepare: async (opened) => {
        before = await rowsOf(opened);
      },
      choose: (_, index) =>
        index === 1 ? { kind: 'move', accountId: other.id } : { kind: 'stop' },
    });
    expect(await undoClose()).toEqual({ stayed: 0 });
    await sameAgain(app, before);
  });
});

/** The write lands, but its answer is lost: the Save Tracker keeps it and sends it again. */
const loseOneAnswer = (app: LoanApp) => {
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = async (statements) => {
    app.storage.transaction = works;
    await works(statements);
    throw new Error('answer lost');
  };
};

describe('a payment comes back beside a plan over the whole 1,000.00', () => {
  const plannedWithout = async () => {
    const app = await openLoanApp([one], ON_ACCOUNT);
    wait();
    await app.remove(one);
    await respread(app);
    wait();
    return app;
  };

  it.each<[string, (app: LoanApp) => Promise<unknown>]>([
    ['Restore', (app) => app.restoreOne('one')],
    ['"Restore all"', (app) => app.restoreAll()],
    ['Undo', (app) => app.undo()],
  ])('is trimmed once when %s is sent twice', async (_, press) => {
    const app = await plannedWithout();
    loseOneAnswer(app);
    await expect(press(app)).rejects.toThrow('Not saved yet');
    const landed = await app.stored();
    await act(() => app.tracker.flush());
    await act(() => app.tracker.finish());
    expect(await app.stored()).toEqual(landed);
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
    expect(await app.bin()).toEqual([]);
    expect(await beatenRows(app)).toEqual([]);
  });

  it.each(['archived', 'settled'] as const)('is refused on an %s Loan', async (reason) => {
    const app = await plannedWithout();
    if (reason === 'archived') await act(() => app.hooks.current.archive.mutateAsync(LOAN));
    else await app.add(paid('all', 100000));
    wait();
    const before = await app.stored();
    expect(await app.restoreOne('one')).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-refused', reason },
    });
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 1 });
    expect(await app.stored()).toEqual(before);
  });
});

it('"Restore all" says which came back when the Installment stays, and it can come back later', async () => {
  const app = await openLoanApp([], ON_ACCOUNT);
  await app.storage.transaction([accountStatement(account)]);
  await respread(app);
  const last = (await waitingRows(app)).at(-1);
  if (last === undefined) throw new Error('no plan');
  const payment = paid('late', 25000);
  await app.add(payment);
  wait();
  await app.remove(payment, last);
  wait();
  expect(await app.restoreAll()).toEqual({ restored: 1, kept: 1 });
  expect(await app.entries()).toContain('late');
  expect(await app.bin()).toEqual([last.id]);
  expect(await left(app)).toBe(75000);
  expect(await amounts(app)).toEqual([25000, 25000, 25000]);
  expect(await app.restoreAll()).toEqual({ restored: 0, kept: 1 });
  await single(app, payment);
  wait();
  expect(await app.restoreOne(last.id)).toEqual({ kind: 'restored' });
  expect(await amounts(app)).toEqual([25000, 25000, 25000, 25000]);
  expect(await beatenRows(app)).toEqual([]);
});

describe('"Restore all" with payments of two Loans', () => {
  const ofSecond = loanRow('second', LOAN_2, 'loan-payment', 20000, { direction: 'inflow' });

  /** The first plan was made without its payment, the second one with it. */
  const bothPaid = async () => {
    const app = await openLoanApp([one], ON_ACCOUNT);
    await secondLoan(app);
    await app.add(ofSecond);
    await respread(app, LOAN_2);
    wait();
    await app.remove(one, ofSecond);
    await respread(app);
    wait();
    return app;
  };
  const planOf2 = async (app: LoanApp): Promise<Entry[]> =>
    (await waitingRows(app)).filter((row) => row.loanId === LOAN_2);

  it('trims only the plan that asks for too much', async () => {
    const app = await bothPaid();
    const before = await planOf2(app);
    expect(await app.restoreAll()).toEqual({ restored: 2, kept: 0 });
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
    expect(await planOf2(app)).toEqual(before);
    expect(await beatenRows(app)).toEqual([]);
  });

  it('is planned again for both when the other Loan changes before the write', async () => {
    const app = await bothPaid();
    const works = app.storage.transaction.bind(app.storage);
    let sent = 0;
    app.storage.transaction = async (statements) => {
      sent += 1;
      if (sent === 1) {
        await works([
          { sql: 'UPDATE loans SET updated_at = updated_at + 1 WHERE id = ?', params: [LOAN_2] },
        ]);
        await works(statements);
        // The first plan rests on what is no longer so: not one row or trim of it lands.
        expect(await app.bin()).toEqual(['one', 'second']);
        expect(await amounts(app)).toEqual([25000, 25000, 25000, 25000]);
        return;
      }
      await works(statements);
    };
    await app.restoreAll();
    expect(sent).toBeGreaterThan(1);
    expect(await app.bin()).toEqual([]);
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
  });
});

it('Undo of a close: a moved Installment with nothing left to ask for goes for good', async () => {
  const { app, old, groupId, undoClose } = await closedAccount({
    prepare: planWith(more500),
    choose: (_, index) => (index === 3 ? { kind: 'move', accountId: other.id } : { kind: 'stop' }),
  });
  await single(app, more500);
  expect(await undoClose()).toEqual({ stayed: 0 });
  expect((await waitingRows(app)).map((row) => [row.amount, row.accountId])).toEqual([
    [37500, account.id],
    [37500, account.id],
    [25000, account.id],
  ]);
  expect(await outcome(app, groupId)).toMatchObject({ bin: [] });
  // Like every Installment a plan drops: a Delete Marker, and no item in Recently Deleted.
  expect(await app.bin()).toEqual(['more']);
  const gone = `SELECT row_id AS id FROM delete_markers WHERE row_id = '${old[3]?.id ?? ''}'`;
  expect(await app.storage.query(gone)).toHaveLength(1);
});
