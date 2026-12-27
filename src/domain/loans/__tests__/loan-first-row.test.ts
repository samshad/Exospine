/** The sums of a Loan edit while another row than the start is first. */
import { describe, expect, it } from 'vitest';

import { loanFloor, type LoanSums, sumsOfFirstRow } from '../loan-edit-plan';

/** Stored Principal 1,150.00; only 200.00 "Borrow more" is left, and 100.00 is paid. */
const sums = {
  loan: { principal: 115000 },
  started: 20000,
  paid: 10000,
  forgiven: 0,
} as LoanSums;

describe('sumsOfFirstRow', () => {
  it('takes the amount of the first row for the Principal', () => {
    expect(sumsOfFirstRow(sums, { amount: 20000 as never }).loan.principal).toBe(20000);
  });

  it('keeps the sums as they are with no Principal row', () => {
    expect(sumsOfFirstRow(sums, null)).toBe(sums);
  });

  it('lets that amount go down to what was paid', () => {
    expect(loanFloor(sumsOfFirstRow(sums, { amount: 20000 as never }))).toBe(10000n);
  });
});
