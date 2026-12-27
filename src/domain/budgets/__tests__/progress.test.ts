import { describe, expect, it } from 'vitest';
import { budgetPercent, budgetProgress, isWarningTone, ratioOf, TOO_LARGE } from '../..';
import { budget, money } from './budget-fixtures';

const at = (counted: number, over = {}) =>
  budgetProgress(budget({ amount: money(10000), ...over }), counted);

describe('budgetProgress bands (story 3)', () => {
  it.each([
    [7400, 'normal'],
    [7500, 'warning'],
    [9900, 'warning'],
    [9999, 'warning'],
    [10000, 'over'],
    [15000, 'over'],
  ])('counted %i is %s', (counted, band) => {
    expect(at(counted).band).toBe(band);
  });
  it('tests the band on exact money, not the rounded percent', () => {
    const p = budgetProgress(budget({ amount: money(100000) }), 99999);
    expect(p.band).toBe('warning');
    expect(p.ratio).toBe(99);
  });
  it('ratio is the whole percent rounded down, so it matches the band', () => {
    expect(at(7499).ratio).toBe(74);
    expect(at(7500).ratio).toBe(75);
    expect(at(9999).ratio).toBe(99);
    expect(at(10000).ratio).toBe(100);
    expect(at(0).ratio).toBe(0);
  });
});

describe('budgetProgress remaining and status (stories 49 to 51)', () => {
  it('remaining is amount minus counted, below zero when over', () => {
    expect(at(2500).remaining).toBe(7500);
    expect(at(12500).remaining).toBe(-2500);
  });
  it('expense is On track below 100 and Over from 100', () => {
    expect(at(9999).status).toBe('on-track');
    expect(at(10000).status).toBe('over');
  });
  it('income is On track below 100 and Reached from 100', () => {
    const income = { side: 'income' } as const;
    expect(at(9999, income).status).toBe('on-track');
    expect(at(10000, income).status).toBe('reached');
  });
});

describe('budgetProgress with refunds (story 42)', () => {
  it('shows real numbers, an empty bar, normal band and the refund note', () => {
    const p = at(-2000);
    expect(p.remaining).toBe(12000);
    expect(p.ratio).toBe(0);
    expect(p.band).toBe('normal');
    expect(p.status).toBe('on-track');
    expect(p.refundNote).toBe(true);
  });
  it('has no refund note when the count is zero or above', () => {
    expect(at(0).refundNote).toBe(false);
    expect(at(1).refundNote).toBe(false);
  });
});

describe('budgetProgress with a total too large (story 61)', () => {
  it('returns no ratio, band or status', () => {
    const p = budgetProgress(budget(), TOO_LARGE);
    expect(p).toEqual({
      remaining: TOO_LARGE,
      ratio: null,
      hundredths: null,
      overspent: false,
      band: null,
      status: null,
      refundNote: false,
    });
  });
  it('remaining too large when the subtraction overflows', () => {
    const p = budgetProgress(budget({ amount: money(Number.MAX_SAFE_INTEGER) }), -5);
    expect(p.remaining).toBe(TOO_LARGE);
    expect(p.band).toBeNull();
  });
});

describe('budgetPercent follows Percentage precision (story 3)', () => {
  const nearly = budgetProgress(budget({ amount: money(1000000) }), 999960);
  it('floors 99.996 at 0, 1 and 2 decimals, never 100', () => {
    expect(budgetPercent(nearly, 0)).toBe(99);
    expect(budgetPercent(nearly, 1)).toBe(99.9);
    expect(budgetPercent(nearly, 2)).toBe(99.99);
  });
  it('shows exactly 100 at the amount and above', () => {
    expect(budgetPercent(at(10000), 2)).toBe(100);
    expect(budgetPercent(at(12550), 1)).toBe(125.5);
  });
  it('is 0 for nothing or a refund count, null when there is no share', () => {
    expect(budgetPercent(at(0), 1)).toBe(0);
    expect(budgetPercent(at(-500), 1)).toBe(0);
    expect(budgetPercent(budgetProgress(budget(), TOO_LARGE), 1)).toBeNull();
  });
});

describe('overspent and ratioOf', () => {
  it('is overspent only when remaining is below zero', () => {
    expect(at(9999).overspent).toBe(false);
    expect(at(10000).overspent).toBe(false);
    expect(at(10001).overspent).toBe(true);
    expect(budgetProgress(budget(), TOO_LARGE).overspent).toBe(false);
  });
  it('ratioOf rounds down, floors a refund count at 0 and is null when it cannot say', () => {
    const b = budget({ amount: money(10000) });
    expect(ratioOf(b, 7499)).toBe(74);
    expect(ratioOf(b, -5)).toBe(0);
    expect(ratioOf(b, TOO_LARGE)).toBeNull();
    expect(ratioOf(budget({ amount: money(0) }), 5)).toBeNull();
  });
});

describe('isWarningTone (red only for an exceeded Expense Budget)', () => {
  it.each([
    ['expense', true, true],
    ['expense', false, false],
    ['income', true, false],
    ['income', false, false],
  ] as const)('%s, exceeded %s is %s', (side, exceeded, warning) => {
    expect(isWarningTone(side, exceeded)).toBe(warning);
  });
});
