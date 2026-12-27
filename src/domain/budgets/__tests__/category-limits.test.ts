import { describe, expect, it } from 'vitest';
import {
  allocatedSum,
  LIMIT_SHARE_CAP,
  limitBase,
  limitCoversCategories,
  limitMoney,
  limitOverParent,
  shareOfMoney,
} from '../..';
import { budget, catId } from './budget-fixtures';
import { cat, fixedLimit, shareLimit, sub, units } from './limit-fixtures';

const bud = budget({ amount: units(40000) });

describe('limitMoney', () => {
  it('is the amount of a fixed limit and the share of the base for a percentage one', () => {
    expect(limitMoney(fixedLimit('food', 5000), units(40000))).toBe(5000);
    expect(limitMoney(shareLimit('food', 2500), units(40000))).toBe(10000);
  });

  it('rounds half away from zero', () => {
    expect(limitMoney(shareLimit('food', 5000), units(5))).toBe(3);
    expect(limitMoney(shareLimit('food', 4999), units(5))).toBe(2);
  });

  it('caps the share at 1000%', () => {
    expect(shareOfMoney(units(10000), units(1000))).toBe(LIMIT_SHARE_CAP);
    expect(shareOfMoney(units(10001), units(1000))).toBe(LIMIT_SHARE_CAP);
    expect(shareOfMoney(units(9999), units(1000))).toBeLessThan(LIMIT_SHARE_CAP);
  });
});

describe('limitBase (story 76)', () => {
  const food = cat('food');
  const eatingOut = sub('eating-out', 'food');

  it('uses the Budget amount for a main Category', () => {
    expect(limitBase(bud, [fixedLimit('food', 10000)], food)).toBe(40000);
  });

  it("uses the parent's limit money for a Subcategory", () => {
    expect(limitBase(bud, [shareLimit('food', 2500)], eatingOut)).toBe(10000);
    expect(limitBase(bud, [fixedLimit('food', 7000)], eatingOut)).toBe(7000);
  });

  it('uses the Budget amount for a Subcategory whose parent has no limit', () => {
    expect(limitBase(bud, [], eatingOut)).toBe(40000);
  });
});

describe('allocatedSum (story 79, owner item 10)', () => {
  const categories = [
    cat('food'),
    sub('eating-out', 'food'),
    cat('fun'),
    cat('pay', { kind: 'income' }),
  ];

  it('adds the main Categories on the Budget Side, not their Subcategories', () => {
    const limits = [
      fixedLimit('food', 10000),
      fixedLimit('eating-out', 4000),
      shareLimit('fun', 1000),
    ];
    expect(allocatedSum(bud, limits, categories)).toBe(14000);
  });

  it('keeps but does not count a limit on the other Side', () => {
    const limits = [fixedLimit('food', 10000), fixedLimit('pay', 99999)];
    expect(allocatedSum(bud, limits, categories)).toBe(10000);
  });

  it('does not count a main Category outside the Budget scope', () => {
    const scoped = budget({ amount: units(40000), excludedCategoryIds: [catId('fun')] });
    const limits = [fixedLimit('food', 10000), fixedLimit('fun', 500)];
    expect(allocatedSum(scoped, limits, categories)).toBe(10000);
  });

  it('counts the in-scope Subcategory limits when only a Subcategory is named', () => {
    const named = budget({
      amount: units(40000),
      kind: 'automatic',
      includedCategoryIds: [catId('eating-out')],
    });
    const limits = [fixedLimit('food', 10000), fixedLimit('eating-out', 4000)];
    expect(allocatedSum(named, limits, categories)).toBe(4000);
  });

  it('counts the main limit, not its Subcategories, when the main Category is named', () => {
    const named = budget({
      amount: units(40000),
      kind: 'automatic',
      includedCategoryIds: [catId('food')],
    });
    const limits = [fixedLimit('food', 10000), fixedLimit('eating-out', 4000)];
    expect(allocatedSum(named, limits, categories)).toBe(10000);
  });

  it("takes a named Subcategory's percent of its parent's limit (story 76)", () => {
    const named = budget({
      amount: units(400),
      kind: 'automatic',
      includedCategoryIds: [catId('eating-out')],
    });
    const limits = [fixedLimit('food', units(100)), shareLimit('eating-out', 5000)];
    expect(allocatedSum(named, limits, categories)).toBe(units(50));
  });

  it('is 0 with no limits and too-large when the sum is', () => {
    expect(allocatedSum(bud, [], categories)).toBe(0);
    const big = [fixedLimit('food', Number.MAX_SAFE_INTEGER), fixedLimit('fun', 5)];
    expect(allocatedSum(bud, big, categories)).toBe('too-large');
  });
});

describe('limitOverParent (story 74)', () => {
  const categories = [cat('food'), sub('a', 'food'), sub('b', 'food')];

  it('flags Subcategory limits that add up to more than the parent', () => {
    const limits = [fixedLimit('food', 10000), fixedLimit('a', 6000), fixedLimit('b', 4001)];
    expect(limitOverParent(bud, limits, categories, catId('food'))).toBe(true);
  });

  it('does not flag a sum equal to or below the parent', () => {
    const limits = [fixedLimit('food', 10000), fixedLimit('a', 6000), fixedLimit('b', 4000)];
    expect(limitOverParent(bud, limits, categories, catId('food'))).toBe(false);
  });

  it('takes a percent Subcategory against the parent money', () => {
    const limits = [fixedLimit('food', 10000), shareLimit('a', 6000), shareLimit('b', 5000)];
    expect(limitOverParent(bud, limits, categories, catId('food'))).toBe(true);
  });

  it('flags Subcategory limits too large to count', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const limits = [fixedLimit('food', 10000), fixedLimit('a', big), fixedLimit('b', big)];
    expect(limitOverParent(bud, limits, categories, catId('food'))).toBe(true);
  });

  it('sums only the Subcategories in the Budget scope', () => {
    const narrowed = budget({
      amount: units(40000),
      kind: 'automatic',
      includedCategoryIds: [catId('a')],
    });
    const limits = [fixedLimit('food', 10000), fixedLimit('a', 6000), fixedLimit('b', 9000)];
    expect(limitOverParent(narrowed, limits, categories, catId('food'))).toBe(false);
    expect(limitOverParent(bud, limits, categories, catId('food'))).toBe(true);
  });

  it('does not flag a parent without a limit', () => {
    expect(limitOverParent(bud, [fixedLimit('a', 99999)], categories, catId('food'))).toBe(false);
  });
});

describe('limitCoversCategories (story 77)', () => {
  const categories = [cat('food'), sub('a', 'food'), sub('b', 'food'), cat('fun')];

  it("counts a parent's own Category and its Subcategories", () => {
    expect(limitCoversCategories(catId('food'), categories)).toEqual(['food', 'a', 'b']);
  });

  it('counts only its own Category for a Subcategory', () => {
    expect(limitCoversCategories(catId('a'), categories)).toEqual(['a']);
  });
});
