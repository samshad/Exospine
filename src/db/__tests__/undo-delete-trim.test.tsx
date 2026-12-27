/** The Undo of a deleted "lend more" row brings its part of the payment plan back too (#663, L177). */
import type { Entry } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listUnusedLoanEntries } from '../repositories/loan-delete-repository';
import { accountStatement } from '../testing/account-fixture';
import { loanRow } from '../testing/loan-fixture';
import { beatenRows, bulk, single, undo } from './delete-trim-setup';
import { LOAN, TODAY } from './loan-action-setup';
import {
  account,
  LOAN_2,
  ON_ACCOUNT,
  respread,
  secondLoan,
  wait,
  waitingRows,
} from './undo-close-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const more = lent('more', 50000);

const BOTH = [
  ['the single delete', single],
  ['the bulk delete', bulk],
] as const;

/** 1,000.00 and 500.00 lent, 4 Installments of 375.00. */
const planOf1500 = async () => {
  // Money from an Account: such a Loan takes a payment without a Category.
  const app = await openLoanApp([more], { ...ON_ACCOUNT, startMode: 'account' });
  await respread(app);
  return app;
};
/** Every Entry of both Loans, without the stamp that each write moves on. */
const rowsOf = async (app: LoanApp) =>
  (await Promise.all([LOAN, LOAN_2].map((id) => listUnusedLoanEntries(app.storage, id))))
    .flat()
    .map((row) => ({ ...row, updatedAt: 0 }))
    .sort((a, b) => a.id.localeCompare(b.id));
const amounts = async (app: LoanApp, loanId = LOAN) =>
  (await waitingRows(app)).filter((row) => row.loanId === loanId).map((row) => row.amount);
const TRIMMED = [37500, 37500, 25000];

describe.each(BOTH)('the Undo of %s', (_, remove) => {
  it('brings the row and every Installment back as they were', async () => {
    const app = await planOf1500();
    const before = await rowsOf(app);
    const groupId = await remove(app, more);
    expect(await amounts(app)).toEqual(TRIMMED);
    await undo(app, groupId);
    expect(await rowsOf(app)).toEqual(before);
    expect(await app.bin()).toEqual([]);
    expect(await beatenRows(app)).toEqual([]);
  });

  it('leaves the plan alone when an Installment was paid meanwhile', async () => {
    const app = await planOf1500();
    const groupId = await remove(app, more);
    wait();
    await app.storage.transaction([accountStatement(account)]);
    const [due] = await waitingRows(app);
    const paidNow = await act(() =>
      app.hooks.current.pay.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount: 37500,
        date: TODAY,
        today: TODAY,
        accountId: account.id,
        paying: due?.id ?? null,
      }),
    );
    expect(paidNow).toMatchObject({ kind: 'done' });
    const plan = await waitingRows(app);
    expect(plan).toHaveLength(2);
    await undo(app, groupId);
    expect(await app.entries()).toContain('more');
    expect(await waitingRows(app)).toEqual(plan);
  });

  it('leaves the plan alone after a Respread meanwhile', async () => {
    const app = await planOf1500();
    const groupId = await remove(app, more);
    await respread(app);
    const plan = await waitingRows(app);
    await undo(app, groupId);
    expect(await app.entries()).toContain('more');
    expect(await waitingRows(app)).toEqual(plan);
  });

  it('brings nothing back twice when it is pressed twice', async () => {
    const app = await planOf1500();
    const before = await rowsOf(app);
    const groupId = await remove(app, more);
    await undo(app, groupId);
    const stored = await app.stored();
    await expect(undo(app, groupId)).rejects.toThrow();
    expect(await app.stored()).toEqual(stored);
    expect(await rowsOf(app)).toEqual(before);
  });

  it('brings both plans of a Loan with two plans back', async () => {
    const app = await planOf1500();
    const second = (await waitingRows(app)).map((row, index) => ({
      ...row,
      id: `extra-${String(index)}` as Entry['id'],
    }));
    await app.add(...second);
    const before = await rowsOf(app);
    const groupId = await remove(app, more);
    expect(await rowsOf(app)).not.toEqual(before);
    await undo(app, groupId);
    expect(await rowsOf(app)).toEqual(before);
  });
});

describe('an Undo that did not go through at once', () => {
  /** Presses Undo with a storage that fails, before or after it wrote. */
  async function kept(landed: boolean) {
    const app = await planOf1500();
    const before = await rowsOf(app);
    const groupId = await single(app, more);
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = async (statements) => {
      if (landed) await works(statements);
      throw new Error('no answer');
    };
    await expect(undo(app, groupId)).rejects.toThrow('Not saved yet');
    app.storage.transaction = works;
    const flush = async () => {
      await act(() => app.tracker.flush());
      await act(() => app.tracker.finish());
    };
    return { app, before, flush };
  }

  it.each([
    ['was refused', false],
    ['lost its answer', true],
  ])('%s: the next try brings all back, once', async (_, landed) => {
    const { app, before, flush } = await kept(landed);
    await flush();
    expect(await rowsOf(app)).toEqual(before);
    expect(await app.bin()).toEqual([]);
    expect(app.late).toEqual([]);
  });

  it('was held back by a payment: the row comes back and the plan stays', async () => {
    const { app, flush } = await kept(false);
    await app.add(paid('late', 10000));
    const plan = await waitingRows(app);
    await flush();
    expect(await app.entries()).toContain('more');
    expect(await waitingRows(app)).toEqual(plan);
    expect(app.late).toEqual([]);
  });
});

describe('the Undo of a bulk delete', () => {
  const more2 = loanRow('more-2', LOAN_2, 'loan-principal', 20000);
  /** Two Loans, each with money lent on top that its plan holds. */
  const twoLoans = async () => {
    const app = await planOf1500();
    await secondLoan(app);
    await app.add(more2);
    await respread(app, LOAN_2);
    return app;
  };

  it('brings an Installment of the same delete back with the plan', async () => {
    const app = await planOf1500();
    await app.storage.transaction([accountStatement(account)]);
    const before = await rowsOf(app);
    const groupId = await bulk(app, more, ...(await waitingRows(app)).slice(0, 1));
    await undo(app, groupId);
    expect(await rowsOf(app)).toEqual(before);
  });

  it('brings the plan back only for the Loan that did not change', async () => {
    const app = await twoLoans();
    const plan = await amounts(app);
    const groupId = await bulk(app, more, more2);
    await respread(app, LOAN_2);
    const changed = await amounts(app, LOAN_2);
    await undo(app, groupId);
    expect(await app.bin()).toEqual([]);
    expect(await amounts(app)).toEqual(plan);
    expect(await amounts(app, LOAN_2)).toEqual(changed);
  });

  it('plans again when one Loan changes while it waits: the other gets its plan back', async () => {
    const app = await twoLoans();
    const plan = await amounts(app);
    const groupId = await bulk(app, more, more2);
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = async (statements) => {
      app.storage.transaction = works;
      await app.storage.transaction([
        { sql: `UPDATE loans SET updated_at = updated_at + 5000 WHERE id = '${LOAN_2}'` },
      ]);
      await works(statements);
    };
    const changed = await amounts(app, LOAN_2);
    await undo(app, groupId);
    expect(await app.bin()).toEqual([]);
    expect(await amounts(app)).toEqual(plan);
    expect(await amounts(app, LOAN_2)).toEqual(changed);
  });

  it('leaves the plan alone when the "lend more" row was deleted forever', async () => {
    const app = await planOf1500();
    const payment = loanRow('fee', LOAN_2, 'loan-principal', 1000);
    await secondLoan(app);
    await app.add(payment);
    const groupId = await bulk(app, more, payment);
    await act(async () => {
      await app.hooks.current.deleteForever.mutateAsync(await app.binItem('more'));
    });
    await undo(app, groupId);
    expect(await app.entries()).not.toContain('more');
    expect(await amounts(app)).toEqual(TRIMMED);
  });
});

it('never uses the record of one database for another', async () => {
  const first = await planOf1500();
  const groupId = await single(first, more);
  // The same Loan with the same rows and stamps: only the place of the record tells them apart.
  const second = await openLoanApp([more, ...(await waitingRows(first))], {
    ...ON_ACCOUNT,
    startMode: 'account',
  });
  await second.removeAs(groupId, more);
  await undo(second, groupId);
  expect(await second.entries()).toContain('more');
  expect(await amounts(second)).toEqual(TRIMMED);
  // The record of the first database is still there for its own Undo.
  await undo(first, groupId);
  expect(await amounts(first)).toEqual([37500, 37500, 37500, 37500]);
});
