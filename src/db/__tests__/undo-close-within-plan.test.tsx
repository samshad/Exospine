/** Undo of closing an Account: the payment plan never asks for more than is left on its Loan (#663, L177). */
import type { Entry } from '@/domain';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { single } from './delete-trim-setup';
import {
  account,
  closedAccount,
  idsOf,
  LOAN_2,
  more500,
  other,
  outcome,
  planWith,
  secondLoan,
  waitingRows,
} from './undo-close-setup';
import { lent, type LoanApp } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

/** The Installment at `moved` goes to the other Account, the others are stopped. */
const moveOnly = (moved: number) => (_: Entry, index: number) =>
  index === moved ? { kind: 'move' as const, accountId: other.id } : { kind: 'stop' as const };

const amountsOn = async (app: LoanApp) =>
  (await waitingRows(app)).map((row) => [row.amount, row.accountId]);

it('takes it from the last ones when the first Installment was moved', async () => {
  const { app, old, groupId, undoClose } = await closedAccount({
    prepare: planWith(more500),
    choose: moveOnly(0),
  });
  await single(app, more500);
  expect(await undoClose()).toEqual({ stayed: 1 });
  expect(await amountsOn(app)).toEqual([
    [37500, account.id],
    [37500, account.id],
    [25000, account.id],
  ]);
  expect(await outcome(app, groupId)).toMatchObject({
    waiting: idsOf(old.slice(0, 3)),
    bin: idsOf(old.slice(3)),
  });
});

it('moves an Installment back that it trims itself', async () => {
  const more = lent('more', 20000);
  const { app, old, groupId, undoClose } = await closedAccount({
    prepare: planWith(more),
    choose: moveOnly(3),
  });
  await single(app, more);
  expect(await undoClose()).toEqual({ stayed: 0 });
  expect(await amountsOn(app)).toEqual([
    [30000, account.id],
    [30000, account.id],
    [30000, account.id],
    [10000, account.id],
  ]);
  expect(await outcome(app, groupId)).toMatchObject({ waiting: idsOf(old), bin: [] });
});

it('brings the plan of the other Loan back exactly', async () => {
  const { app, old, groupId, undoClose } = await closedAccount({
    prepare: async (opened) => {
      await planWith(more500)(opened);
      await secondLoan(opened);
    },
  });
  await single(app, more500);
  expect(await undoClose()).toEqual({ stayed: 1 });
  const ofSecond = (rows: readonly Entry[]) =>
    rows.filter((row) => row.loanId === LOAN_2).map(({ id, amount }) => ({ id, amount }));
  expect(ofSecond(old)).toHaveLength(4);
  expect(ofSecond(await waitingRows(app))).toEqual(ofSecond(old));
  expect(await outcome(app, groupId)).toMatchObject({ waitingSum: 200000 });
});
