import type { AccountId } from '../accounts/account';
import type { BookId } from '../books/book';
import type { Category, CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import { mainCategoryOf } from '../entries/category-breakdown';
import type { MonthTotalsGroup } from '../entries/filter-totals';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import { isTooLarge, type TotalAmount } from '../money/total-amount';
import type { TaxRate } from '../tax/tax-rate';
import { taxLabelOf } from '../tax/tax-return';
import { calendarSpanOf, spanStart } from './report-span';
import type { BreakdownKey, ReportViewSettings } from './report-state';
import { reportTotals, type ReportTotals } from './report-totals';

/** One read group of Breakdown: a month's sum split by everything a Group by can use. */
export type BreakdownTotalsGroup = MonthTotalsGroup & {
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
  readonly accountId: AccountId | null;
  readonly bookId: BookId;
  readonly taxLabel: string | null;
  readonly taxRate: TaxRate | null;
  /** Any tax field is set on the Entry (D9). */
  readonly hasTax: boolean;
};

export type BreakdownRowKey =
  | { readonly kind: 'category'; readonly id: CategoryId | null }
  | {
      readonly kind: 'subcategory';
      readonly mainId: CategoryId | null;
      readonly id: CategoryId | null;
    }
  | { readonly kind: 'account'; readonly id: AccountId | null }
  | { readonly kind: 'book'; readonly id: BookId }
  | { readonly kind: 'month' | 'quarter' | 'year'; readonly from: CivilDate }
  | {
      readonly kind: 'tax';
      readonly label: string | null;
      readonly rate: TaxRate | null;
      readonly hasTax: boolean;
    };

/** A named row of totals; `children` hold the Then by rows (empty when Then by is None). */
export interface ReportBreakdownRow {
  readonly key: BreakdownRowKey;
  readonly totals: ReportTotals;
  readonly children: readonly ReportBreakdownRow[];
}

export interface BreakdownBlock {
  readonly currency: CurrencyCode;
  readonly total: ReportTotals;
  readonly rows: readonly ReportBreakdownRow[];
}

/** What `breakdownBlocks` groups by, plus the two things only the screen knows: names and gaps. */
export interface BreakdownKeys {
  readonly groupBy: BreakdownKey;
  readonly thenBy: BreakdownKey | 'none';
  /** The row's shown label, used to break ties A to Z. */
  readonly label: (key: BreakdownRowKey) => string;
  /** True when the row's record no longer exists ("Deleted ..."); such rows sort last. */
  readonly deleted: (key: BreakdownRowKey) => boolean;
}

/** The keys a report reads: Tax off reads Tax rate as Main category; a Then by equal to Group by is None. */
export function effectiveBreakdown(
  view: Pick<ReportViewSettings, 'groupBy' | 'thenBy'>,
  taxOn: boolean,
): { groupBy: BreakdownKey; thenBy: BreakdownKey | 'none' } {
  const groupBy = !taxOn && view.groupBy === 'tax-rate' ? 'main-category' : view.groupBy;
  const then = !taxOn && view.thenBy === 'tax-rate' ? 'main-category' : view.thenBy;
  return { groupBy, thenBy: then === groupBy ? 'none' : then };
}

type CategoryMap = ReadonlyMap<CategoryId, Category>;

/** A group's main Category; a Category that is gone keeps its own id. */
export function mainIdOf(group: BreakdownTotalsGroup, byId: CategoryMap): CategoryId | null {
  const own = group.categoryId === null ? undefined : byId.get(group.categoryId);
  return own === undefined ? group.categoryId : mainCategoryOf(own, byId).id;
}

function keyOf(
  group: BreakdownTotalsGroup,
  by: BreakdownKey,
  parent: BreakdownKey | null,
  byId: CategoryMap,
): BreakdownRowKey {
  switch (by) {
    case 'main-category':
      return { kind: 'category', id: mainIdOf(group, byId) };
    case 'subcategory': {
      const id = group.subcategoryId;
      // One "No subcategory" row per group; per main only under a Main category row (its main above).
      const perMain = id !== null || parent === 'main-category';
      return { kind: 'subcategory', mainId: perMain ? mainIdOf(group, byId) : null, id };
    }
    case 'account':
      return { kind: 'account', id: group.accountId };
    case 'book':
      return { kind: 'book', id: group.bookId };
    case 'month':
      return { kind: 'month', from: group.month };
    case 'quarter':
    case 'year':
      return { kind: by, from: spanStart(calendarSpanOf(by, group.month), group.month) };
    case 'tax-rate':
      return group.hasTax
        ? { kind: 'tax', label: taxLabelOf(group.taxLabel), rate: group.taxRate, hasTax: true }
        : { kind: 'tax', label: null, rate: null, hasTax: false };
  }
}

const isDated = (key: BreakdownRowKey): key is Extract<BreakdownRowKey, { from: CivilDate }> =>
  key.kind === 'month' || key.kind === 'quarter' || key.kind === 'year';

/** "No account", "No subcategory", "No tax" and a null Category: the row for none. */
function isNone(key: BreakdownRowKey): boolean {
  switch (key.kind) {
    case 'category':
    case 'subcategory':
    case 'account':
      return key.id === null;
    case 'tax':
      return !key.hasTax;
    default:
      return false;
  }
}

/** Money moved: the amounts without their signs, added; a too-large one counts as the most. */
export function moneyMoved(amounts: readonly TotalAmount[]): number {
  return amounts.reduce<number>(
    (sum, amount) => sum + (isTooLarge(amount) ? Number.POSITIVE_INFINITY : Math.abs(amount)),
    0,
  );
}

/**
 * D39's order for rows without a date: `last` rows last, then most money moved first, ties A to Z.
 * `moved` can be Infinity on both sides, so it is compared, never subtracted.
 */
export function compareMoneyMoved(
  a: { readonly last: boolean; readonly moved: number; readonly label: string },
  b: { readonly last: boolean; readonly moved: number; readonly label: string },
): number {
  if (a.last !== b.last) return a.last ? 1 : -1;
  if (a.moved !== b.moved) return a.moved > b.moved ? -1 : 1;
  return a.label.localeCompare(b.label);
}

/** D39: dates oldest first; else most money moved first, ties A to Z; "No ..." and "Deleted ..." last. */
function sortRows(rows: ReportBreakdownRow[], keys: BreakdownKeys): ReportBreakdownRow[] {
  const ranked = ({ key, totals }: ReportBreakdownRow) => ({
    last: isNone(key) || keys.deleted(key),
    moved: moneyMoved([totals.income, totals.expense]),
    label: keys.label(key),
  });
  return rows.sort((a, b) => {
    const rankedA = ranked(a);
    const rankedB = ranked(b);
    if (rankedA.last === rankedB.last && isDated(a.key) && isDated(b.key)) {
      return a.key.from.localeCompare(b.key.from);
    }
    return compareMoneyMoved(rankedA, rankedB);
  });
}

function rowsFor(
  groups: readonly BreakdownTotalsGroup[],
  currency: CurrencyCode,
  levels: readonly BreakdownKey[],
  keys: BreakdownKeys,
  byId: CategoryMap,
  parent: BreakdownKey | null,
): ReportBreakdownRow[] {
  const [by, ...rest] = levels;
  if (by === undefined) return [];
  const parts = new Map<string, { key: BreakdownRowKey; groups: BreakdownTotalsGroup[] }>();
  for (const group of groups) {
    const key = keyOf(group, by, parent, byId);
    const id = JSON.stringify(key);
    const part = parts.get(id) ?? { key, groups: [] };
    part.groups.push(group);
    parts.set(id, part);
  }
  const rows: ReportBreakdownRow[] = [];
  for (const { key, groups: own } of parts.values()) {
    const totals = reportTotals(own).find((t) => t.currency === currency);
    if (totals === undefined) continue;
    rows.push({ key, totals, children: rowsFor(own, currency, rest, keys, byId, by) });
  }
  return sortRows(rows, keys);
}

/**
 * Totals per currency (A to Z), each split by Group by and, inside every row, by Then by. Every
 * figure comes from `reportTotals` over the groups it holds, so the rows add up to the block total.
 */
export function breakdownBlocks(
  groups: readonly BreakdownTotalsGroup[],
  keys: BreakdownKeys,
  categories: readonly Category[],
): BreakdownBlock[] {
  const byId: CategoryMap = new Map(categories.map((c) => [c.id, c]));
  const levels = keys.thenBy === 'none' ? [keys.groupBy] : [keys.groupBy, keys.thenBy];
  return reportTotals(groups)
    .sort((a, b) => compareCurrencyCodes(a.currency, b.currency))
    .map((total) => ({
      currency: total.currency,
      total,
      rows: rowsFor(
        groups.filter((g) => g.currency === total.currency),
        total.currency,
        levels,
        keys,
        byId,
        null,
      ),
    }));
}
