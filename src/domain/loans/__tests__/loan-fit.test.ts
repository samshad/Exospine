import { describe, expect, it } from 'vitest';
import { loanFitsEntry, paymentCap, paymentDirection, TOO_LARGE } from '../..';
import { EUR, loan, m, USD } from './loan-fixtures';

const entry = { currency: USD, direction: 'inflow' } as const;

describe('loanFitsEntry (stories 95, 96)', () => {
  it('fits a Lent Loan to an inflow and a Borrowed one to an outflow, same currency', () => {
    expect(loanFitsEntry(loan(), 5000, entry)).toBe(true);
    expect(loanFitsEntry(loan(), 5000, { ...entry, direction: 'outflow' })).toBe(false);
    const borrowed = loan({ direction: 'borrowed' });
    expect(loanFitsEntry(borrowed, 5000, { ...entry, direction: 'outflow' })).toBe(true);
    expect(loanFitsEntry(borrowed, 5000, entry)).toBe(false);
    expect(loanFitsEntry(loan(), 5000, { ...entry, currency: EUR })).toBe(false);
  });

  it('never fits a settled or archived Loan', () => {
    expect(loanFitsEntry(loan(), 0, entry)).toBe(false);
    expect(loanFitsEntry(loan({ isArchived: true }), 5000, entry)).toBe(false);
  });

  it('fits a Loan of any Book and one with a too-large Remaining', () => {
    expect(loanFitsEntry(loan(), TOO_LARGE, entry)).toBe(true);
  });

  it('knows the payment side', () => {
    expect(paymentDirection(loan())).toBe('inflow');
    expect(paymentDirection(loan({ direction: 'borrowed' }))).toBe('outflow');
  });
});

describe('paymentCap (story 98)', () => {
  it('is what is left, plus the saved payment itself when editing', () => {
    expect(paymentCap(5000)).toBe(5000);
    expect(paymentCap(5000, m(2000))).toBe(7000);
  });

  it('is too large when Remaining is', () => {
    expect(paymentCap(TOO_LARGE, m(1))).toBe(TOO_LARGE);
  });
});
