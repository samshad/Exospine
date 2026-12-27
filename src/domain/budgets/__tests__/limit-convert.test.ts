import { describe, expect, it } from 'vitest';
import {
  convertLimits,
  LIMIT_SHARE_CAP,
  limitInDecimals,
  limitsInMode,
  MAX_MINOR_UNITS,
} from '../..';
import { budget } from './budget-fixtures';
import { cat, fixedLimit, shareLimit, sub, units } from './limit-fixtures';

const categories = [cat('food'), sub('out', 'food'), cat('fun')];

describe('convertLimits (stories 75, P4)', () => {
  it('turns amounts into shares of the Budget, and Subcategories into shares of the parent', () => {
    const bud = budget({ amount: units(40000) });
    const limits = [fixedLimit('food', 10000), fixedLimit('out', 2500), fixedLimit('fun', 4000)];
    const result = convertLimits(bud, limits, categories, 'percentage');
    const share = (id: string) => result.find((l) => l.categoryId === id)?.limitShare;
    expect(share('food')).toBe(2500);
    expect(share('out')).toBe(2500);
    expect(share('fun')).toBe(1000);
    expect(result.every((l) => l.limitAmount === null)).toBe(true);
  });

  it('turns shares back into amounts, mains first', () => {
    const bud = budget({ amount: units(40000) });
    const limits = [shareLimit('out', 2500), shareLimit('food', 2500)];
    const result = convertLimits(bud, limits, categories, 'fixed');
    expect(result.map((l) => [l.categoryId, l.limitAmount, l.limitShare])).toEqual([
      ['food', 10000, null],
      ['out', 2500, null],
    ]);
  });

  it('rounds half away from zero', () => {
    const bud = budget({ amount: units(3) });
    // 1 / 3 = 33.33 bp-of-percent: 3333.33 -> 3333; 2 / 3 -> 6666.67 -> 6667
    const result = convertLimits(
      bud,
      [fixedLimit('food', 1), fixedLimit('fun', 2)],
      categories,
      'percentage',
    );
    expect(result.map((l) => l.limitShare)).toEqual([3333, 6667]);
    const half = budget({ amount: units(8) });
    // 1/8 = 12.5% exactly 1250; 5% of 10 = 0.5 -> 1
    expect(
      convertLimits(half, [shareLimit('fun', 1250)], categories, 'fixed')[0]?.limitAmount,
    ).toBe(1);
    expect(
      convertLimits(budget({ amount: units(10) }), [shareLimit('fun', 500)], categories, 'fixed')[0]
        ?.limitAmount,
    ).toBe(1);
  });

  it('gives 0 for a zero base and keeps the row', () => {
    const bud = budget({ amount: units(0) });
    const result = convertLimits(bud, [fixedLimit('food', 500)], categories, 'percentage');
    expect(result).toHaveLength(1);
    expect(result[0]?.limitShare).toBe(0);
    const back = convertLimits(bud, [shareLimit('food', 500)], categories, 'fixed');
    expect(back[0]?.limitAmount).toBe(0);
  });

  it('stores the cap when the share goes over it', () => {
    const bud = budget({ amount: units(100) });
    const result = convertLimits(bud, [fixedLimit('food', 5000)], categories, 'percentage');
    expect(result[0]?.limitShare).toBe(LIMIT_SHARE_CAP);
  });

  it('takes a Subcategory share against the parent money after it was converted', () => {
    const bud = budget({ amount: units(30000) });
    // the parent 1001 of 30000 becomes 334 bp, which is 1002; 501 of 1002 is exactly 50%
    const result = convertLimits(
      bud,
      [fixedLimit('food', 1001), fixedLimit('out', 501)],
      categories,
      'percentage',
    );
    expect(result.map((l) => l.limitShare)).toEqual([334, 5000]);
  });
});

describe('limitsInMode (#700): limits that come back take the mode of their Budget', () => {
  const money = budget({ amount: units(40000), limitMode: 'fixed' });
  const percent = budget({ amount: units(40000), limitMode: 'percentage' });
  const stored = (limits: ReturnType<typeof limitsInMode>) =>
    limits.map((l) => [l.categoryId, l.limitAmount, l.limitShare]);

  it('takes the share of a returning Subcategory of its live main Category', () => {
    const live = [shareLimit('food', 5000)];
    const result = limitsInMode(percent, [fixedLimit('out', 5000)], live, categories);
    expect(stored(result)).toEqual([['out', null, 2500]]);
  });

  it('takes the money of a returning Subcategory from its live main Category', () => {
    const live = [fixedLimit('food', 20000)];
    const result = limitsInMode(money, [shareLimit('out', 2500)], live, categories);
    expect(stored(result)).toEqual([['out', 5000, null]]);
  });

  it('takes the Budget as the base when the main Category has no limit', () => {
    const toShare = limitsInMode(percent, [fixedLimit('out', 5000)], [], categories);
    expect(stored(toShare)).toEqual([['out', null, 1250]]);
    const toMoney = limitsInMode(money, [shareLimit('out', 2500)], [], categories);
    expect(stored(toMoney)).toEqual([['out', 10000, null]]);
  });

  it('converts a main Category and its Subcategory that come back together, main first', () => {
    const amounts = [fixedLimit('out', 5000), fixedLimit('food', 20000)];
    expect(stored(limitsInMode(percent, amounts, [], categories))).toEqual([
      ['out', null, 2500],
      ['food', null, 5000],
    ]);
    const shares = [shareLimit('out', 2500), shareLimit('food', 5000)];
    expect(stored(limitsInMode(money, shares, [], categories))).toEqual([
      ['out', 5000, null],
      ['food', 20000, null],
    ]);
  });

  it('gives a limit that fits back as the same object, beside one that does not', () => {
    const fits = shareLimit('fun', 1234);
    const mixed = limitsInMode(percent, [fits, fixedLimit('food', 10000)], [], categories);
    expect(mixed[0]).toBe(fits);
    const amount = fixedLimit('fun', 777);
    expect(limitsInMode(money, [amount], [], categories)[0]).toBe(amount);
  });

  it('takes a Subcategory share of the real money of a live main Category', () => {
    const small = budget({ amount: units(99), limitMode: 'percentage' });
    const live = [shareLimit('food', 3333)];
    // the main is 33 of 99: 11 is a third of it, not the 11.11% it is of the Budget
    const result = limitsInMode(small, [fixedLimit('out', 11)], live, categories);
    expect(stored(result)).toEqual([['out', null, 3333]]);
  });
});

describe('limitInDecimals (#700)', () => {
  it.each([
    [30000, 2, 0, 300],
    [300, 0, 2, 30000],
    [30000, 2, 3, 300000],
    [30050, 2, 0, 301],
    [30049, 2, 0, 300],
    [30, 2, 0, 1],
    [0, 2, 0, 0],
    [0, 0, 8, 0],
    [MAX_MINOR_UNITS, 0, 2, MAX_MINOR_UNITS],
    [MAX_MINOR_UNITS, 0, 8, MAX_MINOR_UNITS],
    [30049, 2, 2, 30049],
  ])('%i from %i to %i decimals is %i', (amount, from, to, wanted) => {
    expect(limitInDecimals(units(amount), from, to)).toBe(wanted);
  });
});
