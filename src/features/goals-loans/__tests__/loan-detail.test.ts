/** The figure "Interest and fees" of the Loan page (#813). */
import { describe, expect, it } from 'vitest';

import { loanDetailBody } from '../model/loan-detail';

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
