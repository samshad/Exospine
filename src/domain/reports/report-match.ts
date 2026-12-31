import type { Account, AccountId } from '../accounts/account';
import type { Book } from '../books/book';
import { bookOrHome } from '../books/book';
import type { Category, CategoryId } from '../categories/category';
import type { Period } from '../dates/period';
import { amountBounds, type AmountBound } from '../entries/amount-bounds';
import type { CurrencyCode } from '../money/currency-code';
import { countsToward } from '../entries/counting';
import { toCountableEntry, type Entry, type EntryId } from '../entries/entry';
import { entryHasTax } from '../entries/entry-facts';
import {
  EMPTY_FILTER,
  entryMatchesFilter,
  type EntryFilter,
  type EntryFilterContext,
} from '../entries/entry-filter';
import { parseSearch } from '../entries/entry-search';
import { sideOf } from '../entries/refund';
import type { NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import { parseTaxRate } from '../tax/tax-rate';
import { ALL_BOOKS_SCOPE } from '../books/book-scope';
import { reportBookIds, toEntryFilter, type ReportFilter } from './report-filter';
import { REPORT_POLICY } from './report-policy';

/** What a match reads besides the Entry: the resolved period and the live records. */
export interface ReportMatchContext {
  readonly period: Period;
  readonly accounts: ReadonlyMap<AccountId, Account>;
  readonly categories: ReadonlyMap<CategoryId, Category>;
  readonly books: readonly Book[];
  readonly marks: NumberMarks;
  readonly info: (code: CurrencyCode) => CurrencyInfo;
  /** The financed starts (`financedStarts`), each with its Loan's counted Category (ADR 0056). */
  readonly financedStarts?: ReadonlyMap<EntryId, CategoryId | null>;
}

/** Tax per D9: any tax field set, none, or one rate; a rate that does not read narrows nothing. */
function taxMatches(e: Entry, taxed: boolean, f: ReportFilter, marks: NumberMarks): boolean {
  switch (f.tax.kind) {
    case 'any':
      return true;
    case 'with':
      return taxed;
    case 'without':
      return !taxed;
    case 'rate': {
      const rate = parseTaxRate(f.tax.rateText, marks);
      return !rate.ok || (taxed && e.taxRate === rate.value);
    }
  }
}

/**
 * A financed start is an expense under its Loan's Category, whatever its own kind: the Side and
 * Category choices read that, every other choice the row itself.
 */
function startMatches(
  e: Entry,
  counted: CategoryId | null,
  filter: EntryFilter,
  ctx: EntryFilterContext,
): boolean {
  const category = counted === null ? undefined : ctx.categories.get(counted);
  const parent = category?.parentId ?? null;
  const underLoan = {
    ...e,
    categoryId: parent ?? category?.id ?? null,
    subcategoryId: parent === null ? null : (category?.id ?? null),
  };
  const { categoryIds, notTheseCategories, subcategoryIds, noSubcategory } = filter;
  const choice = { categoryIds, notTheseCategories, subcategoryIds, noSubcategory };
  return (
    filter.side !== 'income' &&
    entryMatchesFilter(e, { ...filter, side: 'all', categoryIds: [] }, ctx) &&
    entryMatchesFilter(underLoan, { ...EMPTY_FILTER, ...choice }, ctx)
  );
}

/**
 * The Custom Report's match, ready to run over many Entries (`f` already through `withTaxSetting`).
 * Only Posted Entries on a Side and the financed starts count; a chosen id naming no record matches nothing.
 */
export function reportMatcher(f: ReportFilter, ctx: ReportMatchContext): (e: Entry) => boolean {
  const bookIds = reportBookIds(f.books, ctx.books);
  const entryFilter = toEntryFilter(f, ctx.period);
  // Bounds read in each Entry's own currency; filled the first time a currency shows up.
  const bounds = new Map<CurrencyCode, AmountBound>();
  const entryCtx: EntryFilterContext = {
    accounts: ctx.accounts,
    categories: ctx.categories,
    // The Book picks replace the page scope; `bookIds` narrows below.
    scope: ALL_BOOKS_SCOPE,
    budgets: [],
    terms: parseSearch(f.search, ctx.marks, ctx.info),
    bounds,
    info: ctx.info,
    partner: () => null,
  };
  return (e) => {
    if (!bounds.has(e.currency)) {
      const read = amountBounds(f.minAmount, f.maxAmount, [e.currency], ctx.info, ctx.marks);
      for (const [code, bound] of read) bounds.set(code, bound);
    }
    const inBooks = bookIds === null || bookIds.includes(bookOrHome(e.bookId));
    const counted = ctx.financedStarts?.get(e.id);
    if (counted !== undefined) {
      return (
        inBooks &&
        taxMatches(e, true, f, ctx.marks) &&
        startMatches(e, counted, entryFilter, entryCtx)
      );
    }
    const kind = e.categoryId === null ? null : (ctx.categories.get(e.categoryId)?.kind ?? null);
    const countable = toCountableEntry(e, kind);
    return (
      sideOf(countable) !== null &&
      countsToward(countable, REPORT_POLICY.custom) &&
      inBooks &&
      taxMatches(e, entryHasTax(e), f, ctx.marks) &&
      entryMatchesFilter(e, entryFilter, entryCtx)
    );
  };
}

/** Whether one Entry counts in the report: the domain reference the SQL must equal. */
export function reportEntryMatches(e: Entry, f: ReportFilter, ctx: ReportMatchContext): boolean {
  return reportMatcher(f, ctx)(e);
}
