import { describe, expect, it } from 'vitest';

import {
  EMPTY_FILTER,
  EMPTY_REPORT_FILTER,
  HOME_BOOK_ID,
  parseAccountId,
  parseCategoryId,
  reportBookIds,
  toEntryFilter,
  withTaxSetting,
  type Period,
  type ReportFilter,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { biz, must } from '../../entries/__tests__/transfer-fixtures';

const june: Period = { kind: 'month', from: day('2026-06-01'), to: day('2026-06-30') };
const named = biz('studio');
const archived = biz('old', { isArchived: true });

describe('EMPTY_REPORT_FILTER', () => {
  it('starts as this month with nothing narrowing', () => {
    expect(EMPTY_REPORT_FILTER.period).toEqual({ kind: 'rolling', preset: 'this-month' });
    expect(EMPTY_REPORT_FILTER.books).toEqual([]);
    expect(EMPTY_REPORT_FILTER.tax).toEqual({ kind: 'any' });
  });
});

describe('toEntryFilter', () => {
  it('carries every Entry Filter part and the resolved dates', () => {
    const f: ReportFilter = {
      ...EMPTY_REPORT_FILTER,
      side: 'expense',
      accountIds: [must(parseAccountId('a1'))],
      categoryIds: [must(parseCategoryId('food'))],
      notTheseCategories: true,
      subcategoryIds: [must(parseCategoryId('coffee'))],
      noSubcategory: true,
      search: 'milk',
      minAmount: '5',
      maxAmount: '9',
    };
    expect(toEntryFilter(f, june)).toEqual({
      ...EMPTY_FILTER,
      from: june.from,
      to: june.to,
      side: 'expense',
      accountIds: f.accountIds,
      categoryIds: f.categoryIds,
      notTheseCategories: true,
      subcategoryIds: f.subcategoryIds,
      noSubcategory: true,
      currencies: [],
      search: 'milk',
      minAmount: '5',
      maxAmount: '9',
    });
  });

  it('leaves the dates open for All time', () => {
    const all: Period = { kind: 'all-time', from: null, to: null };
    expect(toEntryFilter(EMPTY_REPORT_FILTER, all)).toMatchObject({ from: null, to: null });
  });
});

describe('reportBookIds', () => {
  const books = [named, archived, biz('later')];

  it('is null for All books', () => {
    expect(reportBookIds([], books)).toBeNull();
  });

  it('reads Home as its fixed id', () => {
    expect(reportBookIds(['home'], books)).toEqual([HOME_BOOK_ID]);
  });

  it('reads Business as every Business Book now, archived and later ones too', () => {
    expect(reportBookIds(['business'], books)).toEqual([named.id, archived.id, 'later']);
    expect(reportBookIds(['business'], [named])).toEqual([named.id]);
  });

  it('keeps a named set exact and de-duplicated', () => {
    expect(reportBookIds([named.id, 'home', named.id], books)).toEqual([named.id, HOME_BOOK_ID]);
  });

  it('gives an empty set for Business when none exists', () => {
    expect(reportBookIds(['business'], [])).toEqual([]);
  });
});

describe('withTaxSetting', () => {
  const withTax: ReportFilter = { ...EMPTY_REPORT_FILTER, tax: { kind: 'with' } };

  it('hides a stored tax choice while Tax is off, without losing it', () => {
    expect(withTaxSetting(withTax, false).tax).toEqual({ kind: 'any' });
    expect(withTax.tax).toEqual({ kind: 'with' });
  });

  it('keeps the choice while Tax is on', () => {
    expect(withTaxSetting(withTax, true)).toBe(withTax);
  });
});
