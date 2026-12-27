/** Respread with nothing waiting, after the ways people really pay a Loan back (#663, L104). */
import { type CivilDate, editedInstallments, type Entry, type Loan } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { loanRow } from '../testing/loan-fixture';
import { LOAN } from './loan-action-setup';
import { ON_ACCOUNT, respread, waitingRows } from './undo-close-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-05-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const on = (value: string) => value as CivilDate;
/** 1,000.00 lent, to be paid back in 5 months from January 5. */
const FIVE = { ...ON_ACCOUNT, installmentCount: 5, firstDueDate: on('2026-01-05') };
const payments = (cents: number, ...dates: string[]) =>
  dates.map((date, i) => paid(`paid-${String(i)}`, cents, { occurredOn: on(date) }));
const forgiven = (cents: number) =>
  loanRow('forgiven', LOAN, 'loan-forgiveness', cents, { direction: 'inflow' });

const plan = async (app: LoanApp) =>
  (await waitingRows(app)).map(({ dueOn, amount }) => `${String(dueOn)} ${String(amount)}`);

/** The stored waiting rows, as the edit form is handed them. */
const handed = async (app: LoanApp) =>
  (await waitingRows(app)).map(({ id, dueOn, amount }) => ({
    id,
    dueOn: on(dueOn ?? ''),
    amount,
    interest: null,
  }));

/** The rows the edit form shows for the stored Loan; null when none waits. */
async function formPlan(app: LoanApp) {
  const stored = await getLoan(app.storage, LOAN);
  if (stored === null) throw new Error('fixture');
  const rows = editedInstallments(stored, stored.loan, await handed(app));
  return rows?.map(({ dueOn, amount }) => `${dueOn} ${String(amount)}`) ?? null;
}

const FROM_MARCH = ['2026-03-05 20000', '2026-04-05 20000', '2026-05-05 20000'];

it.each<[string, Partial<Loan>, Entry[], string[]]>([
  ['paid early', FIVE, payments(20000, '2025-12-20', '2025-12-28'), FROM_MARCH],
  ['paid late', FIVE, payments(20000, '2026-04-11', '2026-05-18'), FROM_MARCH],
  ['paid twice in one month', FIVE, payments(20000, '2026-01-05', '2026-01-29'), FROM_MARCH],
  [
    'forgiven in part, never paid',
    FIVE,
    [forgiven(50000)],
    ['01', '02', '03', '04', '05'].map((month) => `2026-${month}-05 10000`),
  ],
  [
    'paid and forgiven: a forgiveness is no payment',
    FIVE,
    [...payments(20000, '2026-01-05', '2026-02-05'), forgiven(30000)],
    ['2026-03-05 10000', '2026-04-05 10000', '2026-05-05 10000'],
  ],
  [
    'uneven: the last takes the rounding',
    FIVE,
    payments(20000, '2026-01-05').concat(paid('odd', 10001)),
    ['2026-03-05 23333', '2026-04-05 23333', '2026-05-05 23333'],
  ],
  ['one payment planned, none made', { ...FIVE, installmentCount: 1 }, [], ['2026-01-05 100000']],
  [
    'two of four paid, the last on the 31st',
    { ...FIVE, installmentCount: 4, firstDueDate: on('2026-01-31') },
    payments(25000, '2026-02-28', '2026-03-31'),
    ['2026-03-31 25000', '2026-04-30 25000'],
  ],
])('stores what the edit form counts: %s', async (_name, loan, rows, want) => {
  const app = await openLoanApp(rows, loan);
  expect(await formPlan(app)).toBeNull();
  await respread(app);
  expect(await plan(app)).toEqual(want);
  expect(await formPlan(app)).toEqual(want);
});

it.each([
  ['one planned payment, paid short', 1, payments(40000, '2026-01-05'), '2026-02-05 60000'],
  [
    'all paid, then lent more',
    2,
    [...payments(50000, '2026-01-05', '2026-02-05'), lent('more', 30000)],
    '2026-03-05 30000',
  ],
])('writes one for all that is left, and a second press adds none: %s', async (...given) => {
  const [, installmentCount, rows, want] = given;
  const app = await openLoanApp(rows, { ...FIVE, installmentCount });
  await respread(app);
  expect(await plan(app)).toEqual([want]);
  const again = await act(() => app.hooks.current.respread.mutateAsync({ loanId: LOAN }));
  expect(again).toMatchObject({ kind: 'refused', reason: 'already-respread' });
  expect(await plan(app)).toEqual([want]);
});

it.each<[string, Partial<Loan>]>([
  ['no plan', { planKind: 'flexible', installmentCount: null, firstDueDate: null }],
  ['no count', { ...FIVE, installmentCount: null }],
])('writes nothing for a Loan with %s, also after a payment', async (_name, loan) => {
  const app = await openLoanApp(payments(20000, '2026-01-05'), loan);
  const result = await act(() => app.hooks.current.respread.mutateAsync({ loanId: LOAN }));
  expect(result).toMatchObject({ kind: 'refused', reason: 'not-installments' });
  expect(await plan(app)).toEqual([]);
});
