/** The figure "Interest and fees" of the Loan page (#813). */
import { describe, expect, it } from 'vitest';

import { loanDetailBody, undatedLeft } from '../model/loan-detail';

const body = (interestPaid: number) =>
  loanDetailBody(
    {
      loan: { direction: 'borrowed', planKind: 'installments', isArchived: false },
      started: 1000000,
      paid: 83333,
      remaining: 916667,
      interestPaid,
      settled: false,
    },
    'left',
  );

describe('loanDetailBody', () => {
  it('adds "Interest and fees" as the fourth figure', () => {
    const { metrics } = body(4667);
    expect(metrics).toHaveLength(4);
    expect(metrics[3]).toEqual({ key: 'interest', label: 'Interest and fees', value: 4667 });
  });

  it('keeps three figures with no interest', () => {
    expect(body(0).metrics).toHaveLength(3);
  });
});

describe('undatedLeft (#700)', () => {
  // 250.00 left of 1000.00 on an Installments Loan.
  const left = (planKind: 'installments' | 'flexible', isArchived = false, settled = false) => ({
    loan: { direction: 'lent' as const, planKind, isArchived },
    started: 100000,
    paid: 75000,
    remaining: settled ? 0 : 25000,
    interestPaid: 0,
    settled,
  });
  const plan = left('installments');

  it('is what is left less what waits, only where a part has no due date', () => {
    expect(undatedLeft(plan, 1, 15000)).toBe(10000);
    expect(undatedLeft(plan, 1, 25000)).toBeNull();
    expect(undatedLeft(plan, 2, 30000)).toBeNull();
    expect(undatedLeft(plan, 0, 0)).toBeNull();
    expect(undatedLeft(plan, 1, 'too-large')).toBeNull();
    expect(undatedLeft(left('flexible'), 1, 15000)).toBeNull();
    expect(undatedLeft(left('installments', true), 1, 15000)).toBeNull();
    expect(undatedLeft(left('installments', false, true), 1, 15000)).toBeNull();
  });
});
