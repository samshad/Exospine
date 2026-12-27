import { describe, expect, it } from 'vitest';
import { canDeleteLoan, type LoanDeleteEntry } from '../..';
import { loan } from './loan-fixtures';

const r = (over: Partial<LoanDeleteEntry>): LoanDeleteEntry => ({
  loanId: 'l1',
  kind: 'loan-principal',
  status: 'posted',
  ...over,
});
const installment = r({ kind: 'loan-payment', status: 'scheduled' });

describe('canDeleteLoan (stories 93, 94; plan §10 item 13)', () => {
  it('allows a Loan with no rows, or only its Principal and waiting Installments', () => {
    expect(canDeleteLoan(loan(), [], 0)).toBe(true);
    expect(canDeleteLoan(loan(), [r({}), installment, installment], 0)).toBe(true);
  });

  it.each([
    ['a payment', r({ kind: 'loan-payment' })],
    ['a skipped Installment', r({ kind: 'loan-payment', status: 'skipped' })],
    ['a forgiveness', r({ kind: 'loan-forgiveness' })],
    ['a borrow or lend more row', r({})],
  ])('refuses with %s', (_name, extra) => {
    expect(canDeleteLoan(loan(), [r({}), installment, extra], 0)).toBe(false);
  });

  it('refuses while a Recently Deleted item names the Loan', () => {
    expect(canDeleteLoan(loan(), [r({})], 1)).toBe(false);
  });

  it('ignores rows of other Loans', () => {
    expect(canDeleteLoan(loan(), [r({}), r({ loanId: 'l2', kind: 'loan-payment' })], 0)).toBe(true);
  });
});
