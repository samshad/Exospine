import { describe, expect, it } from 'vitest';
import {
  isSettled,
  loanActionsOffered,
  loanForgiven,
  loanPaid,
  loanRemaining,
  loanStarted,
  MAX_MINOR_UNITS,
  TOO_LARGE,
} from '../..';
import { EUR, loan, m, row } from './loan-fixtures';

describe('loanActionsOffered', () => {
  const offered = (over: Parameters<typeof loan>[0], settled = false) =>
    loanActionsOffered(loan(over), settled);

  it('offers neither Archive nor Respread while two sets of Installments wait', () => {
    const live = loan({ planKind: 'installments' });
    expect(loanActionsOffered(live, false, true)).toEqual({
      pay: true,
      forgive: true,
      more: false,
      respread: false,
      archive: false,
    });
    expect(loanActionsOffered(live, false, false)).toMatchObject({ respread: true, archive: true });
  });

  it('offers payment and forgiveness on an open Loan, more only when Flexible', () => {
    expect(offered({ planKind: 'flexible' })).toEqual({
      pay: true,
      forgive: true,
      more: true,
      respread: false,
      archive: true,
    });
    expect(offered({ planKind: 'installments' })).toMatchObject({ more: false, respread: true });
  });

  it('offers nothing but more on a settled Loan, and nothing on an archived one', () => {
    expect(offered({ planKind: 'flexible' }, true)).toEqual({
      pay: false,
      forgive: false,
      more: true,
      respread: false,
      archive: true,
    });
    expect(offered({ planKind: 'installments', isArchived: true })).toEqual({
      pay: false,
      forgive: false,
      more: false,
      respread: false,
      archive: false,
    });
    expect(offered({ planKind: 'flexible', isArchived: true })).toMatchObject({ more: false });
  });
});

const principal = (amount: number) => row({ kind: 'loan-principal', amount: m(amount) });

describe('loanStarted (story 77)', () => {
  it('sums the Posted Principal rows, borrow or lend more included', () => {
    expect(loanStarted(loan(), [principal(100000), principal(20000)])).toBe(120000);
  });

  it('falls back to the Principal with no Principal row', () => {
    expect(loanStarted(loan(), [row()])).toBe(100000);
  });

  it('ignores other Loans, other currencies and unposted rows', () => {
    const rows = [
      principal(70000),
      { ...principal(1), loanId: 'l2' },
      { ...principal(2), currency: EUR },
      { ...principal(4), status: 'scheduled' as const },
    ];
    expect(loanStarted(loan(), rows)).toBe(70000);
  });

  it('reads too large past the limit', () => {
    const big = principal(MAX_MINOR_UNITS);
    expect(loanStarted(loan(), [big, big])).toBe(TOO_LARGE);
  });
});

describe('loanPaid and loanForgiven (stories 78 to 80)', () => {
  const rows = [
    row({ amount: m(5000) }),
    row({ amount: m(2500) }),
    row({ status: 'scheduled' }),
    row({ status: 'skipped' }),
    row({ currency: EUR }),
    row({ loanId: 'l2' }),
    row({ kind: 'loan-forgiveness', amount: m(3000) }),
  ];

  it('counts only Posted payments of this Loan in its currency', () => {
    expect(loanPaid(loan(), rows)).toBe(7500);
  });

  it('counts only Posted forgiveness rows', () => {
    expect(loanForgiven(loan(), rows)).toBe(3000);
    expect(loanForgiven(loan(), [])).toBe(0);
  });
});

describe('loanRemaining and isSettled', () => {
  it('is Started minus Paid minus Forgiven', () => {
    expect(loanRemaining(100000, 7500, 3000)).toBe(89500);
  });

  it('never goes below zero', () => {
    expect(loanRemaining(100, 80, 40)).toBe(0);
  });

  it('is too large when any part is', () => {
    expect(loanRemaining(TOO_LARGE, 1, 1)).toBe(TOO_LARGE);
    expect(loanRemaining(1, TOO_LARGE, 1)).toBe(TOO_LARGE);
    expect(loanRemaining(1, 1, TOO_LARGE)).toBe(TOO_LARGE);
  });

  it('is settled at zero only', () => {
    expect(isSettled(0)).toBe(true);
    expect(isSettled(1)).toBe(false);
    expect(isSettled(TOO_LARGE)).toBe(false);
  });
});

describe('Paid and the interest (#796)', () => {
  it('leaves nothing after twelve payments of $880.00 with the planned interest', () => {
    const lent = loan({ principal: m(1000000) });
    const payments = Array.from({ length: 12 }, (_, i) =>
      row({ amount: m(88000), loanInterestAmount: m(i < 11 ? 4667 : 4663) }),
    );
    const paid = loanPaid(lent, payments);
    expect(paid).toBe(1000000);
    expect(loanRemaining(loanStarted(lent, payments), paid, 0)).toBe(0);
  });
});
