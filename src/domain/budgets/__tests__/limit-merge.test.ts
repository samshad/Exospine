import { describe, expect, it } from 'vitest';
import { LIMIT_SHARE_CAP, mergedCategoryLists, mergedLimit } from '../..';
import { catId } from './budget-fixtures';
import { fixedLimit, shareLimit, units } from './limit-fixtures';

describe('mergedLimit (story 85)', () => {
  it('sums fixed amounts onto the target', () => {
    const merged = mergedLimit(fixedLimit('a', 300), fixedLimit('b', 500), units(10000));
    expect(merged).toMatchObject({ categoryId: catId('b'), limitAmount: 800, limitShare: null });
  });

  it('holds a fixed sum at the largest amount', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const merged = mergedLimit(fixedLimit('a', big), fixedLimit('b', 5), units(10000));
    expect(merged.limitAmount).toBe(big);
  });

  it('sums the money and recomputes the share against the target base', () => {
    const merged = mergedLimit(shareLimit('a', 1000), shareLimit('b', 2500), units(40000));
    expect(merged).toMatchObject({ limitAmount: null, limitShare: 3500 });
  });

  it('takes the source share against its own base when it has one', () => {
    // source 50% of 1000 = 500; target 10% of 4000 = 400; 900 of 4000 = 22.5%
    const merged = mergedLimit(
      shareLimit('a', 5000),
      shareLimit('b', 1000),
      units(4000),
      units(1000),
    );
    expect(merged.limitShare).toBe(2250);
  });

  it('caps the share and gives 0 for a zero base', () => {
    expect(mergedLimit(shareLimit('a', 90000), shareLimit('b', 90000), units(100)).limitShare).toBe(
      LIMIT_SHARE_CAP,
    );
    expect(mergedLimit(shareLimit('a', 500), shareLimit('b', 500), units(0)).limitShare).toBe(0);
  });
});

describe('mergedCategoryLists', () => {
  const remap = [{ from: catId('a'), to: catId('b') }];
  const ids = (xs: string[]) => xs.map(catId);

  it('moves the source id to the target in the list that held it', () => {
    const out = mergedCategoryLists(
      { includedCategoryIds: ids(['a', 'x']), excludedCategoryIds: ids(['y']) },
      remap,
    );
    expect(out).toEqual({ included: ids(['b', 'x']), excluded: ids(['y']) });
  });

  it("drops the source id when the target is already in either list (the target's setting wins)", () => {
    expect(
      mergedCategoryLists({ includedCategoryIds: ids(['a', 'b']), excludedCategoryIds: [] }, remap),
    ).toEqual({ included: ids(['b']), excluded: [] });
    expect(
      mergedCategoryLists(
        { includedCategoryIds: ids(['a']), excludedCategoryIds: ids(['b']) },
        remap,
      ),
    ).toEqual({ included: [], excluded: ids(['b']) });
  });

  it('applies several remaps in turn', () => {
    const out = mergedCategoryLists(
      { includedCategoryIds: ids(['a', 'c']), excludedCategoryIds: [] },
      [...remap, { from: catId('c'), to: catId('b') }],
    );
    expect(out.included).toEqual(ids(['b']));
  });
});
