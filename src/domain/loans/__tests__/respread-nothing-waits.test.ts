/** Respread when no Installment waits: the count less the payments made, from the plan's next date (#663, L104). */
import { describe, expect, it } from 'vitest';

import type { CivilDate } from '../../dates/civil-date';
import type { EntryId, RepeatUnit } from '../../entries/entry';
import type { WaitingInstallment } from '../installment-changes';
import type { Loan } from '../loan';
import { planRespreadFor } from '../loan-edit-plan';
import { day, loan, m } from './loan-fixtures';

/** 1,200.00 over 12 months from January 5. */
const yearLoan = (over: Partial<Loan> = {}) =>
  loan({
    principal: m(120000),
    planKind: 'installments',
    installmentCount: 12,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2026-01-05'),
    ...over,
  });

function rows(
  given: { loan?: Partial<Loan>; left: number; paymentsMade: number },
  waiting: readonly WaitingInstallment[] = [],
  firstOn?: CivilDate,
) {
  const plan = planRespreadFor(
    {
      loan: yearLoan(given.loan),
      remaining: m(given.left),
      paymentsMade: given.paymentsMade,
    },
    waiting,
    firstOn,
  );
  if (!plan.ok) throw new Error(plan.error);
  return plan.value.created.map((row) => `${row.dueOn} ${String(row.amount)}`);
}

describe('planRespreadFor with nothing waiting', () => {
  it('makes the 9 that are still to pay, from the date after the 3 paid', () => {
    expect(rows({ left: 90000, paymentsMade: 3 })).toEqual([
      '2026-04-05 10000',
      '2026-05-05 10000',
      '2026-06-05 10000',
      '2026-07-05 10000',
      '2026-08-05 10000',
      '2026-09-05 10000',
      '2026-10-05 10000',
      '2026-11-05 10000',
      '2026-12-05 10000',
    ]);
  });

  it.each([
    [12, '2027-01-05 5000'],
    [14, '2027-03-05 5000'],
  ])('makes one on the next date when %i of 12 are paid and something is left', (done, row) => {
    expect(rows({ left: 5000, paymentsMade: done })).toEqual([row]);
  });

  it('makes the whole plan from the first due date when nothing was paid', () => {
    const made = rows({ left: 120000, paymentsMade: 0 });
    expect(made).toHaveLength(12);
    expect(made[0]).toBe('2026-01-05 10000');
  });

  it.each<[RepeatUnit, number, string[]]>([
    ['daily', 10, ['2026-01-25 5000', '2026-02-04 5000']],
    ['weekly', 2, ['2026-02-02 5000', '2026-02-16 5000']],
    ['monthly', 3, ['2026-07-05 5000', '2026-10-05 5000']],
    ['yearly', 1, ['2028-01-05 5000', '2029-01-05 5000']],
  ])('steps past 2 payments on a %s plan, every %i', (intervalUnit, intervalCount, want) => {
    const plan = { installmentCount: 4, intervalUnit, intervalCount };
    expect(rows({ loan: plan, left: 10000, paymentsMade: 2 })).toEqual(want);
  });

  it("takes the plan's own date after a month's end", () => {
    const plan = { installmentCount: 4, firstDueDate: day('2026-01-31') };
    expect(rows({ loan: plan, left: 5000, paymentsMade: 3 })).toEqual(['2026-04-30 5000']);
    expect(rows({ loan: plan, left: 10000, paymentsMade: 2 })[0]).toBe('2026-03-31 5000');
  });

  it('starts where the caller says', () => {
    const plan = { installmentCount: 4 };
    expect(rows({ loan: plan, left: 10000, paymentsMade: 2 }, [], day('2026-09-01'))).toEqual([
      '2026-09-01 5000',
      '2026-10-01 5000',
    ]);
  });
});

it('spreads over as many as wait, from the soonest, whatever was paid', () => {
  const wait = (id: string, dueOn: string): WaitingInstallment => ({
    id: id as EntryId,
    dueOn: day(dueOn),
    amount: m(100),
    interest: null,
  });
  const waiting = [wait('b', '2026-08-05'), wait('a', '2026-07-05')];
  expect(rows({ left: 90000, paymentsMade: 3 }, waiting)).toEqual([
    '2026-07-05 45000',
    '2026-08-05 45000',
  ]);
});
