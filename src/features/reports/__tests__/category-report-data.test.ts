import { testCategory } from '@/db/testing';
import {
  type BenchmarkRow,
  type CategoryId,
  type CategoryMonthGroup,
  type CivilDate,
  type CurrencyCode,
  type MinorUnits,
  TOO_LARGE,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  categoryWindow,
  chosenCurrency,
  EMPTY_CATEGORY_SESSION,
  isCategorySession,
  isEmptyCategorySession,
} from '../model/category-report-data';
import { changeText } from '../model/category-texts';
import { categoryView, shareReadout } from '../model/category-view';

const group = (currency: string, amount: number, count = 1): CategoryMonthGroup => ({
  currency: currency as CurrencyCode,
  kind: 'standard',
  categoryKind: 'expense',
  direction: 'outflow',
  amount: amount as MinorUnits,
  month: '2026-12-01' as CivilDate,
  categoryId: 'c1' as CategoryId,
  subcategoryId: null,
  count,
});

describe('category session', () => {
  it('accepts the default and rejects a changed shape', () => {
    expect(isCategorySession(EMPTY_CATEGORY_SESSION)).toBe(true);
    expect(isEmptyCategorySession(EMPTY_CATEGORY_SESSION)).toBe(true);
    expect(isEmptyCategorySession({ ...EMPTY_CATEGORY_SESSION, lookBack: 6 })).toBe(false);
    for (const bad of [
      null,
      {},
      { ...EMPTY_CATEGORY_SESSION, lookBack: 5 },
      { ...EMPTY_CATEGORY_SESSION, chart: 'donut' },
      { ...EMPTY_CATEGORY_SESSION, scope: { kind: 'one' } },
      { ...EMPTY_CATEGORY_SESSION, kind: 'all' },
    ]) {
      expect(isCategorySession(bad)).toBe(false);
    }
  });
});

describe('categoryWindow', () => {
  it('runs from the look-back months before to the last day of the month', () => {
    expect(categoryWindow('2026-12-01' as CivilDate, 3)).toEqual({
      from: '2026-09-01',
      to: '2026-12-31',
    });
  });
});

describe('chosenCurrency', () => {
  it('keeps the session currency when it has rows, else the one with most Entries', () => {
    const groups = [group('CAD', 100, 1), group('USD', 100, 5)];
    expect(chosenCurrency('CAD' as CurrencyCode, groups, 'expense')).toBe('CAD');
    expect(chosenCurrency('EUR' as CurrencyCode, groups, 'expense')).toBe('USD');
    expect(chosenCurrency(null, groups, 'expense')).toBe('USD');
    expect(chosenCurrency(null, groups, 'income')).toBeNull();
  });
});

describe('changeText', () => {
  it('says above, below, same, new and a dash', () => {
    expect(changeText({ kind: 'percent', value: 18 })).toBe('18% above');
    expect(changeText({ kind: 'percent', value: -12 })).toBe('12% below');
    expect(changeText({ kind: 'percent', value: 0 })).toBe('same');
    expect(changeText({ kind: 'new' })).toBe('new');
    expect(changeText({ kind: 'none' })).toBe('–');
  });
});

describe('categoryView', () => {
  const food = testCategory({ id: 'f' as CategoryId, name: 'Food' });
  const row = (current: number | typeof TOO_LARGE): BenchmarkRow => ({
    category: food,
    current,
    average: 100,
    change: { kind: 'percent', value: 5 },
    percent: 100,
    subcategories: [],
  });
  const text = (amount: unknown) => String(amount);

  it('draws no share part when a figure is too large, and shows the notice flag', () => {
    const view = categoryView({
      rows: [row(TOO_LARGE)],
      months: new Map(),
      month: '2026-12-01' as CivilDate,
      kind: 'expense',
      amountText: text,
      entriesHref: () => '/entries',
    });
    expect(view.tooLarge).toBe(true);
    expect(view.slices).toEqual([]);
  });

  it('gives each part its percent and amount text, and reads the biggest part by default', () => {
    const view = categoryView({
      rows: [row(300)],
      months: new Map(),
      month: '2026-12-01' as CivilDate,
      kind: 'expense',
      amountText: text,
      entriesHref: () => '/entries',
    });
    expect(view.slices).toMatchObject([{ key: 'f', percent: 100, amountText: '300', value: 300 }]);
    expect(shareReadout(view.slices, null)).toEqual({
      title: 'Food',
      lines: [{ label: '300', value: '100%' }],
    });
    expect(shareReadout([], null)).toBeNull();
  });

  it('puts a Category whose share rounds to 0% into Other, so the parts add up to the month', () => {
    const coffee = testCategory({ id: 'k' as CategoryId, name: 'Coffee' });
    const view = categoryView({
      rows: [row(100_000), { ...row(100), category: coffee, percent: 0 }],
      months: new Map(),
      month: '2026-12-01' as CivilDate,
      kind: 'expense',
      amountText: text,
      entriesHref: () => '/entries',
    });
    expect(view.slices.map((slice) => [slice.key, slice.value, slice.other])).toEqual([
      ['f', 100_000, false],
      ['other', 100, true],
    ]);
  });
});
