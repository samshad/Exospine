import { describe, expect, it } from 'vitest';
import { loanTotals, MAX_MINOR_UNITS, TOO_LARGE, type LoanTotalsInput } from '../..';
import { day, EUR, m, USD } from './loan-fixtures';

const input = (over: Partial<LoanTotalsInput>): LoanTotalsInput => ({
  direction: 'lent',
  currency: USD,
  remaining: m(1000),
  nextDue: null,
  ...over,
});

describe('loanTotals (stories 55, 56, 58)', () => {
  it('is empty with no Loans', () => {
    expect(loanTotals([])).toEqual([]);
  });

  it('splits Lent and Borrowed per currency, ordered by code', () => {
    const totals = loanTotals([
      input({ remaining: m(500) }),
      input({ remaining: m(300) }),
      input({ direction: 'borrowed', remaining: m(200) }),
      input({ currency: EUR, direction: 'borrowed', remaining: m(900) }),
    ]);
    expect(totals).toEqual([
      {
        currency: EUR,
        lent: 0,
        borrowed: 900,
        lentUnsettled: 0,
        borrowedUnsettled: 1,
        soonestDue: null,
      },
      {
        currency: USD,
        lent: 800,
        borrowed: 200,
        lentUnsettled: 2,
        borrowedUnsettled: 1,
        soonestDue: null,
      },
    ]);
  });

  it('counts only unsettled Loans and ignores the due date of a settled one', () => {
    const [usd] = loanTotals([
      input({ remaining: m(0), nextDue: day('2026-01-01') }),
      input({ remaining: m(400), nextDue: day('2026-05-01') }),
    ]);
    expect(usd).toMatchObject({ lent: 400, lentUnsettled: 1, soonestDue: day('2026-05-01') });
  });

  it('gives the soonest due date of the currency', () => {
    const [usd] = loanTotals([
      input({ nextDue: day('2026-06-01') }),
      input({ direction: 'borrowed', nextDue: day('2026-04-01') }),
      input({ nextDue: day('2026-05-01') }),
    ]);
    expect(usd?.soonestDue).toBe(day('2026-04-01'));
  });

  it('reads too large when a sum is', () => {
    const [usd] = loanTotals([input({ remaining: m(MAX_MINOR_UNITS) }), input({})]);
    expect(usd?.lent).toBe(TOO_LARGE);
  });
});
