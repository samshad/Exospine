import type { Account, AccountId } from '../accounts/account';
import { budgetCounts } from '../budgets/counting';
import { budgetSpan } from '../budgets/period';
import type { Budget, BudgetId } from '../budgets/budget';
import { isInBookScope, type BookScope } from '../books/book-scope';
import type { Category, CategoryId } from '../categories/category';
import type { GoalId } from '../goals/goal';
import type { LoanId } from '../loans/loan';
import { civilDateParts, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Period } from '../dates/period';
import { foldText } from '../text/fold';
import { isAmountSyntax, type NumberMarks } from '../money/amount-text';
import type { CurrencyCode } from '../money/currency-code';
import type { CurrencyInfo } from '../money/currency-registry';
import type { AmountBound } from './amount-bounds';
import type { Entry, EntryId } from './entry';
import { type Direction, type EntryKind, type EntryStatus, TAXED_ENTRY_KINDS } from './entry-facts';
import { matchesStatus, matchesType } from './entry-filter-kinds';
import { amountTermRange, type SearchClause, type SearchTerm } from './entry-search';

export const ENTRY_SORTS = ['newest', 'oldest', 'largest', 'smallest', 'title'] as const;
export type EntrySort = (typeof ENTRY_SORTS)[number];

export const ENTRY_FILTER_TYPES = [
  'normal',
  'upcoming',
  'repeating',
  'subscription',
  'transfer',
  'balance-correction',
  'loan',
  'tax-settlement',
] as const;
export type EntryFilterType = (typeof ENTRY_FILTER_TYPES)[number];

export type EntrySide = 'all' | 'income' | 'expense';

/** Every choice on the Entries toolbar and Filters panel. Book scope and Title/Notes are not part of it. */
export interface EntryFilter {
  readonly search: string;
  readonly from: CivilDate | null;
  readonly to: CivilDate | null;
  readonly side: EntrySide;
  readonly directions: readonly Direction[];
  readonly categoryIds: readonly CategoryId[];
  readonly notTheseCategories: boolean;
  readonly subcategoryIds: readonly CategoryId[];
  readonly noSubcategory: boolean;
  readonly minAmount: string;
  readonly maxAmount: string;
  readonly accountIds: readonly AccountId[];
  readonly budgetIds: readonly BudgetId[];
  readonly noBudget: boolean;
  readonly goalIds: readonly GoalId[];
  readonly noGoal: boolean;
  readonly loanIds: readonly LoanId[];
  readonly noLoan: boolean;
  readonly types: readonly EntryFilterType[];
  /** Paid status. None chosen lists Posted Entries only; totals are Posted whatever is chosen. */
  readonly statuses: readonly EntryStatus[];
  readonly currencies: readonly CurrencyCode[];
  /** Only Entries with tax. Set aside, not cleared, while Tax is off (`withTaxedOnlySetting`). */
  readonly taxedOnly: boolean;
  readonly sort: EntrySort;
}

export const EMPTY_FILTER: EntryFilter = {
  search: '',
  from: null,
  to: null,
  side: 'all',
  directions: [],
  categoryIds: [],
  notTheseCategories: false,
  subcategoryIds: [],
  noSubcategory: false,
  minAmount: '',
  maxAmount: '',
  accountIds: [],
  budgetIds: [],
  noBudget: false,
  goalIds: [],
  noGoal: false,
  loanIds: [],
  noLoan: false,
  types: [],
  statuses: [],
  currencies: [],
  taxedOnly: false,
  sort: 'newest',
};

/** The panel's choices over the days of `period`: the one filter of the reads of a period. */
export function narrowedTo(panel: EntryFilter, period: Period | null): EntryFilter {
  return { ...panel, from: period?.from ?? null, to: period?.to ?? null };
}

/** Whether an Entry has tax: a taxed kind with a rate or an amount set, 0% included. */
export function entryHasTax(e: Pick<Entry, 'kind' | 'taxRate' | 'taxAmount'>): boolean {
  return (
    (TAXED_ENTRY_KINDS as readonly EntryKind[]).includes(e.kind) &&
    (e.taxRate !== null || e.taxAmount !== null)
  );
}

/** The filter as every read and chip sees it: Tax off drops "Taxed only". */
export function withTaxedOnlySetting(f: EntryFilter, taxEnabled: boolean): EntryFilter {
  return taxEnabled || !f.taxedOnly ? f : { ...f, taxedOnly: false };
}

/** The filter to store for a write: Tax off keeps the stored "Taxed only", which nobody saw. */
export function keepTaxedOnly(
  next: EntryFilter,
  stored: EntryFilter,
  taxEnabled: boolean,
): EntryFilter {
  return taxEnabled ? next : { ...next, taxedOnly: stored.taxedOnly };
}

/**
 * How many Filters-panel kinds are set: categories, amount, accounts, budgets, goals, loans, direction, type, paid status, currency, taxed.
 * `marks` are those the list beside the count reads its bounds with: an Amount bound no currency can
 * read with them is ignored by the match, so it does not count either.
 */
export function activeFilterCount(f: EntryFilter, marks: NumberMarks): number {
  const kinds = [
    f.categoryIds.length > 0,
    isAmountSyntax(f.minAmount, marks) || isAmountSyntax(f.maxAmount, marks),
    f.accountIds.length > 0,
    f.budgetIds.length > 0 || f.noBudget,
    f.goalIds.length > 0 || f.noGoal,
    f.loanIds.length > 0 || f.noLoan,
    f.directions.length > 0,
    f.types.length > 0,
    f.statuses.length > 0,
    f.currencies.length > 0,
    f.taxedOnly,
  ];
  return kinds.filter(Boolean).length;
}

/** True when something narrows the list. Sort and Book scope alone never do. */
export function isFilterActive(f: EntryFilter, marks: NumberMarks): boolean {
  return (
    f.search.trim() !== '' ||
    f.from !== null ||
    f.to !== null ||
    f.side !== 'all' ||
    activeFilterCount(f, marks) > 0
  );
}

/** Clears search, dates, Side and every panel filter; Sort stays. */
export function resetFilter(f: EntryFilter): EntryFilter {
  return { ...EMPTY_FILTER, sort: f.sort };
}

export interface EntryFilterContext {
  readonly accounts: ReadonlyMap<AccountId, Account>;
  readonly categories: ReadonlyMap<CategoryId, Category>;
  readonly scope: BookScope;
  /** The Budgets a Budget choice reads; the ones in Recently Deleted are not in it. */
  readonly budgets: readonly Budget[];
  /** The parsed search text. */
  readonly terms: readonly SearchClause[];
  /** From `amountBounds`; a currency with no entry has no bound. */
  readonly bounds: ReadonlyMap<CurrencyCode, AmountBound>;
  readonly info: (code: CurrencyCode) => CurrencyInfo;
  /** The other half of a Transfer, or null. */
  readonly partner: (e: Entry) => Entry | null;
  /**
   * The financed starts (`financedStarts`), the only Loan rows "Taxed only" finds. Read only by the
   * reference rules and their tests: the app filters in SQL.
   */
  readonly financedStarts?: ReadonlySet<EntryId>;
}

function termMatches(term: SearchTerm, e: Entry, haystack: string, ctx: EntryFilterContext) {
  switch (term.kind) {
    case 'text':
      return haystack.includes(term.text);
    case 'amount': {
      const range = amountTermRange(term, ctx.info(e.currency));
      return range !== null && e.amount >= range[0] && e.amount <= range[1];
    }
    case 'date':
      return e.occurredOn === term.date;
    case 'year':
      return civilDateParts(e.occurredOn).year === term.year;
  }
}

/** The words a person can search on: title, note, Account, Category and Subcategory names. */
function haystackOf(e: Entry, ctx: EntryFilterContext): string {
  const names = [
    e.title,
    e.note,
    e.accountId === null ? '' : (ctx.accounts.get(e.accountId)?.name ?? ''),
    e.categoryId === null ? '' : (ctx.categories.get(e.categoryId)?.name ?? ''),
    e.subcategoryId === null ? '' : (ctx.categories.get(e.subcategoryId)?.name ?? ''),
  ];
  return foldText(names.join('\n'));
}

function matchesSearch(e: Entry, ctx: EntryFilterContext): boolean {
  if (ctx.terms.length === 0) return true;
  const halves = [e, ctx.partner(e)].filter((x): x is Entry => x !== null);
  const haystacks = halves.map((h) => haystackOf(h, ctx));
  return ctx.terms.every((clause) =>
    clause.some((t) => halves.some((h, i) => termMatches(t, h, haystacks[i] ?? '', ctx))),
  );
}

function matchesCategory(e: Entry, f: EntryFilter): boolean {
  if (f.categoryIds.length === 0) return true;
  const listed = e.categoryId !== null && f.categoryIds.includes(e.categoryId);
  if (f.notTheseCategories) return !listed;
  if (!listed) return false;
  const narrow = f.categoryIds.length === 1 && (f.subcategoryIds.length > 0 || f.noSubcategory);
  if (!narrow) return true;
  const sub = e.subcategoryId;
  return sub === null ? f.noSubcategory : f.subcategoryIds.includes(sub);
}

function matchesSide(e: Entry, f: EntryFilter, ctx: EntryFilterContext): boolean {
  if (f.side === 'all') return true;
  const category = e.categoryId === null ? undefined : ctx.categories.get(e.categoryId);
  return category?.kind === f.side;
}

function matchesAmount(e: Entry, ctx: EntryFilterContext): boolean {
  const bound = ctx.bounds.get(e.currency);
  if (bound === undefined) return true;
  return (
    (bound.min === null || e.amount >= bound.min) && (bound.max === null || e.amount <= bound.max)
  );
}

function matchesDates(e: Entry, f: EntryFilter): boolean {
  if (f.from !== null && compareCivilDates(e.occurredOn, f.from) < 0) return false;
  return f.to === null || compareCivilDates(e.occurredOn, f.to) <= 0;
}

/**
 * Whether the Entry counts toward a Budget anywhere in the Budget's whole span, Posted or Scheduled
 * (owner item 8); the Dates filter narrows the range on its own.
 */
function countedBy(budget: Budget, e: Entry, ctx: EntryFilterContext): boolean {
  const span = budgetSpan(budget);
  if (e.occurredOn < span.from || e.occurredOn > span.to) return false;
  const kind = e.categoryId === null ? null : (ctx.categories.get(e.categoryId)?.kind ?? null);
  return (['realized', 'scheduled'] as const).some((policy) =>
    budgetCounts(budget, e, kind, policy),
  );
}

/** Any chosen Budget counts the Entry; "No budget" adds the Entries no Budget counts. */
function matchesBudget(e: Entry, f: EntryFilter, ctx: EntryFilterContext): boolean {
  if (f.budgetIds.length === 0 && !f.noBudget) return true;
  const chosen = ctx.budgets.filter((b) => f.budgetIds.includes(b.id));
  if (chosen.some((b) => countedBy(b, e, ctx))) return true;
  return f.noBudget && !ctx.budgets.some((b) => countedBy(b, e, ctx));
}

/** Any chosen id links the Entry; "No ..." adds the Entries with no link. */
function matchesLink(link: string | null, ids: readonly string[], none: boolean): boolean {
  if (ids.length === 0 && !none) return true;
  return link === null ? none : ids.includes(link);
}

/**
 * The reference rule (02 §4.4.16): every kind of filter must match, and within
 * a kind any choice may. Subcategory choices narrow only when exactly one
 * Category is picked. Search also tries a Transfer's other half so the pair
 * stays one row; every other filter judges each half alone.
 */
export function entryMatchesFilter(e: Entry, f: EntryFilter, ctx: EntryFilterContext): boolean {
  return (
    isInBookScope(e.bookId, ctx.scope) &&
    matchesDates(e, f) &&
    matchesSide(e, f, ctx) &&
    (f.directions.length === 0 || f.directions.includes(e.direction)) &&
    matchesCategory(e, f) &&
    matchesAmount(e, ctx) &&
    (f.accountIds.length === 0 || (e.accountId !== null && f.accountIds.includes(e.accountId))) &&
    matchesBudget(e, f, ctx) &&
    matchesLink(e.goalId, f.goalIds, f.noGoal) &&
    matchesLink(e.loanId, f.loanIds, f.noLoan) &&
    matchesType(e, f) &&
    matchesStatus(e, f) &&
    (f.currencies.length === 0 || f.currencies.includes(e.currency)) &&
    (!f.taxedOnly || entryHasTax(e) || ctx.financedStarts?.has(e.id) === true) &&
    matchesSearch(e, ctx)
  );
}
