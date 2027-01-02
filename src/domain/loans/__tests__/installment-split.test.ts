import { describe, expect, it } from 'vitest';
import {
  type Book,
  HOME_BOOK_ID,
  isEvenSplit,
  largestShare,
  splitInstallments,
  type SplitInput,
  validateLoan,
} from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import { day, loan, m } from './loan-fixtures';

const base: SplitInput = {
  remaining: m(10000),
  count: 3,
  every: 1,
  unit: 'monthly',
  firstOn: day('2026-01-15'),
  payEach: null,
};
const split = (over: Partial<SplitInput> = {}) => {
  const r = splitInstallments({ ...base, ...over });
  if (!r.ok) throw new Error(`split failed: ${r.error}`);
  return r.value;
};

describe('isEvenSplit', () => {
  const even = (...amounts: number[]) =>
    isEvenSplit(
      amounts.map((amount) => ({ dueOn: base.firstOn, amount: m(amount), interest: null })),
    );

  it('compares the Loan parts, not the amounts (#795)', () => {
    const rows = (...interests: number[]) =>
      interests.map((n) => ({ dueOn: base.firstOn, amount: m(88000), interest: m(n) }));
    expect(isEvenSplit(rows(4667, 4667, 4666))).toBe(true);
    expect(isEvenSplit(rows(4667, 100, 4667))).toBe(false);
  });

  it('takes equal rows and a last one that carries only the rounding', () => {
    expect([even(500), even(500, 500), even(3333, 3333, 3334), even(3, 3, 3, 1)]).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it('refuses no rows, another last row and a difference before the last', () => {
    expect([even(), even(20000, 10000), even(3334, 3333, 3333)]).toEqual([false, false, false]);
  });

  it('is no for a long plan whose last row took the shortfalls (#966, gap 3)', () => {
    // 365.00 over 365 days, the first four paid with 0.50 each: 360 of 1.00 and one of 3.00 wait.
    expect(even(...Array<number>(360).fill(100), 300)).toBe(false);
  });
});

describe('splitInstallments (stories 75, 76)', () => {
  it('gives the nearest whole share and the last takes the rounding', () => {
    const rows = split();
    expect(rows.map((r) => r.amount)).toEqual([3333, 3333, 3334]);
    expect(rows.map((r) => r.dueOn)).toEqual([
      day('2026-01-15'),
      day('2026-02-15'),
      day('2026-03-15'),
    ]);
  });

  it('rounds the share up when it is nearer, so the last gets less', () => {
    expect(split({ remaining: m(10), count: 4 }).map((r) => r.amount)).toEqual([3, 3, 3, 1]);
  });

  it('always adds up to what is left', () => {
    for (const count of [1, 2, 7, 12, 60]) {
      const total = split({ remaining: m(99999), count }).reduce((sum, r) => sum + r.amount, 0);
      expect(total).toBe(99999);
    }
  });

  it('keeps the anchor day through short months', () => {
    const rows = split({ count: 4, firstOn: day('2026-01-31') });
    expect(rows.map((r) => r.dueOn)).toEqual([
      day('2026-01-31'),
      day('2026-02-28'),
      day('2026-03-31'),
      day('2026-04-30'),
    ]);
  });

  it('clamps Feb 29 in a leap year and returns to it', () => {
    const yearly = split({ count: 3, unit: 'yearly', firstOn: day('2028-02-29') });
    expect(yearly.map((r) => r.dueOn)).toEqual([
      day('2028-02-29'),
      day('2029-02-28'),
      day('2030-02-28'),
    ]);
    const monthly = split({ count: 2, firstOn: day('2028-01-31') });
    expect(monthly[1]?.dueOn).toBe(day('2028-02-29'));
  });

  it('steps by days, weeks and a custom interval', () => {
    expect(split({ count: 2, unit: 'weekly', every: 2 })[1]?.dueOn).toBe(day('2026-01-29'));
    expect(split({ count: 2, unit: 'daily', every: 10 })[1]?.dueOn).toBe(day('2026-01-25'));
  });

  it('refuses nothing left, a bad count, and shares under one Minor Unit', () => {
    const problem = (over: Partial<SplitInput>) => {
      const r = splitInstallments({ ...base, ...over });
      return r.ok ? null : r.error;
    };
    expect(problem({ remaining: m(0) })).toBe('amount');
    for (const count of [0, -1, 1.5]) expect(problem({ count })).toBe('count');
    expect(problem({ remaining: m(2), count: 4 })).toBe('count');
    expect(problem({ remaining: m(15), count: 10 })).toBe('count');
  });

  /** One payment of 1.00 a day. */
  const daily = (count: number): SplitInput => ({
    ...base,
    remaining: m(count * 100),
    count,
    unit: 'daily',
  });

  it('takes 3,660 payments, the most a plan can have (#966, gap 4)', () => {
    const rows = split(daily(3660));
    expect(rows).toHaveLength(3660);
    expect(new Set(rows.map((r) => r.amount))).toEqual(new Set([100]));
    const saved = loan({
      principal: m(366000),
      countedCategoryId: category('transport').id,
      planKind: 'installments',
      installmentCount: 3660,
      intervalCount: 1,
      intervalUnit: 'daily',
      firstDueDate: base.firstOn,
    });
    const books = [{ id: HOME_BOOK_ID, isArchived: false } as Book];
    const ctx = { startDate: base.firstOn, floor: 0n, termMonths: null, accounts: [], books };
    expect(validateLoan(saved, ctx)).toEqual([]);
  });

  it('refuses 3,661 payments though each would be 1.00 (#966, gap 5)', () => {
    expect(splitInstallments(daily(3661))).toEqual({ ok: false, error: 'count' });
  });

  it('refuses a repeat that is not at least 1, and dates past year 9999', () => {
    const problem = (over: Partial<SplitInput>) => {
      const r = splitInstallments({ ...base, ...over });
      return r.ok ? null : r.error;
    };
    expect(problem({ every: 0 })).toBe('schedule');
    expect(problem({ firstOn: day('9999-12-31') })).toBe('schedule');
  });
});

describe('a new set of the amount paid each time (#796)', () => {
  /** The rows but the last as one (they are alike), the last row and the interest in all. */
  const set = (remaining: number, count: number, payEach: number | null) => {
    const rows = split({
      remaining: m(remaining),
      count,
      payEach: payEach === null ? null : m(payEach),
    });
    const show = rows.map((r) => [r.amount, r.interest]);
    expect(new Set(show.slice(0, -1).map(String)).size).toBe(1);
    const interest = rows.reduce((total, r) => total + (r.interest ?? 0), 0);
    return { each: show[0], last: show.at(-1), interest };
  };

  it.each([
    ['no amount', 1000000, 12, null, [83333, null], [83337, null], 0],
    ['$880.00', 1000000, 12, 88000, [88000, 4667], [88000, 4663], 56000],
    ['yen', 100000, 12, 8800, [8800, 467], [8800, 463], 5600],
    ['a last share above it', 1000000, 12, 83337, [83337, 4], [83337, null], 44],
    ['a share above it (story 56)', 924667, 10, 88000, [92467, null], [92464, null], 0],
  ])('%s', (_, remaining, count, payEach, each, last, interest) => {
    expect(set(remaining, count, payEach)).toEqual({ each, last, interest });
  });

  it('takes the larger of the two shares as the largest', () => {
    expect(largestShare(20000n, 3)).toBe(6667n);
    expect(largestShare(10000n, 3)).toBe(3334n);
    expect(largestShare(1n, 2)).toBeNull();
  });
});
