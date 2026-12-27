import type { AccountId } from '../accounts/account';
import { HOME_BOOK_ID, type Book, type BookId } from '../books/book';
import type { CategoryId } from '../categories/category';
import type { Period } from '../dates/period';
import type { ReportPeriod } from '../dates/rolling-period';
import { EMPTY_FILTER, type EntryFilter, type EntrySide } from '../entries/entry-filter';
import type { NumberMarks } from '../money/amount-text';
import type { CurrencyCode } from '../money/currency-code';

/** A Book choice: Home, every Business Book (read live), or one Book by id. An empty list is "All books". */
export type ReportBookPick = 'home' | 'business' | BookId;

/** The Tax group: any, any tax set, no tax, or one rate as typed. */
export type ReportTaxChoice =
  | { readonly kind: 'any' }
  | { readonly kind: 'with' }
  | { readonly kind: 'without' }
  | { readonly kind: 'rate'; readonly rateText: string };

/** Everything a Custom Report narrows by. Search, bounds and the rate text stay as typed. */
export interface ReportFilter {
  readonly period: ReportPeriod;
  readonly books: readonly ReportBookPick[];
  readonly accountIds: readonly AccountId[];
  readonly side: EntrySide;
  readonly categoryIds: readonly CategoryId[];
  readonly notTheseCategories: boolean;
  readonly subcategoryIds: readonly CategoryId[];
  readonly noSubcategory: boolean;
  readonly tax: ReportTaxChoice;
  readonly currencies: readonly CurrencyCode[];
  readonly search: string;
  readonly minAmount: string;
  readonly maxAmount: string;
  /** The marks both bounds are typed in; missing on a report saved before ADR 0047. */
  readonly typedMarks?: NumberMarks | undefined;
}

/** A new report: this month, nothing else narrowing (D13). */
export const EMPTY_REPORT_FILTER: ReportFilter = {
  period: { kind: 'rolling', preset: 'this-month' },
  books: [],
  accountIds: [],
  side: 'all',
  categoryIds: [],
  notTheseCategories: false,
  subcategoryIds: [],
  noSubcategory: false,
  tax: { kind: 'any' },
  currencies: [],
  search: '',
  minAmount: '',
  maxAmount: '',
};

/**
 * The Entries filter for the dates `period` resolved to: the period, Type, Accounts, Categories,
 * currencies, search and bounds as stored (the panel applies `withCategories` when they change);
 * Books and Tax are judged apart.
 */
export function toEntryFilter(f: ReportFilter, period: Period): EntryFilter {
  return {
    ...EMPTY_FILTER,
    from: period.from,
    to: period.to,
    side: f.side,
    accountIds: f.accountIds,
    categoryIds: f.categoryIds,
    notTheseCategories: f.notTheseCategories,
    subcategoryIds: f.subcategoryIds,
    noSubcategory: f.noSubcategory,
    currencies: f.currencies,
    search: f.search,
    minAmount: f.minAmount,
    maxAmount: f.maxAmount,
  };
}

/**
 * The Books the picks name: null for every Book; Home is its fixed id; `business` is every
 * Business Book now, archived and later ones included; an id is that Book only. An empty result
 * matches no Entry.
 */
export function reportBookIds(
  picks: readonly ReportBookPick[],
  books: readonly Book[],
): readonly BookId[] | null {
  if (picks.length === 0) return null;
  const ids = new Set<BookId>();
  for (const pick of picks) {
    if (pick === 'home') ids.add(HOME_BOOK_ID);
    else if (pick === 'business') {
      for (const book of books) if (book.kind === 'business') ids.add(book.id);
    } else ids.add(pick);
  }
  return [...ids];
}

/** The filter as every read, match and chip sees it: Tax off means any Tax. The stored choice stays. */
export function withTaxSetting(f: ReportFilter, taxEnabled: boolean): ReportFilter {
  return taxEnabled || f.tax.kind === 'any' ? f : { ...f, tax: { kind: 'any' } };
}
