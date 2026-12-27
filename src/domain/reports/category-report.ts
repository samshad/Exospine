import type { Category } from '../categories/category';
import { addMonths } from '../dates/add-months';
import type { CivilDate } from '../dates/civil-date';
import { type BreakdownRow, mainCategoryOf, rankBreakdown } from '../entries/category-breakdown';
import type { CategoryKind } from '../entries/entry-facts';
import { type CategoryMonthGroup, sideOfGroup } from '../entries/filter-totals';
import type { CurrencyCode } from '../money/currency-code';
import {
  addToSum,
  clampedMinorUnits,
  isTooLarge,
  type RunningSum,
  sumTotals,
  totalFromSum,
  type TotalAmount,
} from '../money/total-amount';
import {
  averageDivisor,
  type ChangeLabel,
  changeLabel,
  type LookBack,
  rollingAverage,
} from './rolling-average';

export interface CategoryMonthSum {
  /** The main Category's sum for the month: its own part and every Subcategory's. */
  readonly total: TotalAmount;
  /** Money on the main Category itself is a part named after it. */
  readonly parts: ReadonlyMap<Category, TotalAmount>;
}

/** Per month (first day), per main Category. */
export type CategoryMonths = ReadonlyMap<CivilDate, ReadonlyMap<Category, CategoryMonthSum>>;

export interface BenchmarkRow {
  readonly category: Category;
  readonly current: TotalAmount;
  readonly average: TotalAmount | null;
  readonly change: ChangeLabel;
  /** Share of the month's ranked Categories; 0 for a row that is not ranked. */
  readonly percent: number;
  readonly subcategories: readonly { category: Category; amount: TotalAmount }[];
}

interface Running {
  total: RunningSum;
  parts: Map<Category, RunningSum>;
}

/**
 * Per month, per main Category, the Minor-Unit sum of one side in one currency (Refunds subtract),
 * with the parts it is made of. A Subcategory id in `categoryId` rolls up to its main Category;
 * a group with no Subcategory is the main Category's own part. Transfers and Balance Corrections
 * never count; unknown Categories are skipped.
 */
export function categoryMonthSums(
  groups: readonly CategoryMonthGroup[],
  categories: readonly Category[],
  kind: CategoryKind,
  currency: CurrencyCode,
): CategoryMonths {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const sums = new Map<CivilDate, Map<Category, Running>>();
  for (const group of groups) {
    const counted = sideOfGroup(group);
    // In full, which is all this report shows, a financed start counts nothing.
    if (
      counted?.side !== kind ||
      group.purchaseTax === true ||
      group.currency !== currency ||
      group.categoryId === null
    )
      continue;
    const own = byId.get(group.categoryId);
    if (own === undefined) continue;
    const main = mainCategoryOf(own, byId);
    const sub = group.subcategoryId === null ? undefined : byId.get(group.subcategoryId);
    const part = sub ?? own;
    const month = sums.get(group.month) ?? new Map<Category, Running>();
    const running = month.get(main) ?? { total: 0n, parts: new Map<Category, RunningSum>() };
    running.total = addToSum(running.total, group.amount, counted.refund);
    running.parts.set(part, addToSum(running.parts.get(part) ?? 0n, group.amount, counted.refund));
    month.set(main, running);
    sums.set(group.month, month);
  }
  return new Map(
    [...sums].map(([month, mains]) => [
      month,
      new Map(
        [...mains].map(([main, run]) => [
          main,
          {
            total: totalFromSum(run.total),
            parts: new Map([...run.parts].map(([part, sum]) => [part, totalFromSum(sum)])),
          },
        ]),
      ),
    ]),
  );
}

const asBigInt = (amount: TotalAmount): bigint => BigInt(clampedMinorUnits(amount));

/** The month's ranked Categories: the category-breakdown rule on the month's sums (a too-large sum counts as the largest). */
export function rankMonth(months: CategoryMonths, month: CivilDate): BreakdownRow[] {
  const sums = new Map<Category, bigint>();
  for (const [main, sum] of months.get(month) ?? []) sums.set(main, asBigInt(sum.total));
  return rankBreakdown(sums);
}

const byOrder = (a: Category, b: Category): number =>
  a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);

/** Largest first; a too-large amount is the largest. */
const byAmountDesc = (a: TotalAmount, b: TotalAmount): number =>
  isTooLarge(a) || isTooLarge(b) ? Number(isTooLarge(b)) - Number(isTooLarge(a)) : b - a;

function partsOf(
  months: CategoryMonths,
  month: CivilDate,
  main: Category,
): { category: Category; amount: TotalAmount }[] {
  const parts = months.get(month)?.get(main)?.parts ?? new Map<Category, TotalAmount>();
  return [...parts]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => byAmountDesc(a.amount, b.amount) || byOrder(a.category, b.category));
}

/**
 * The Benchmarks rows (D4, D13), so the list adds up to the month's total: every main Category above
 * 0 this month, largest first; then every one below 0 (its Refunds are larger) and every one at 0
 * with an average above 0, by average largest first (none counts as 0), then Category order.
 * Never-used Categories are left out.
 */
export function benchmarkRows(input: {
  months: CategoryMonths;
  categories: readonly Category[];
  kind: CategoryKind;
  month: CivilDate;
  lookBack: LookBack;
  firstPosted: CivilDate | null;
}): BenchmarkRow[] {
  const { months, kind, month, lookBack } = input;
  const divisor = averageDivisor(month, lookBack, input.firstPosted);
  const priorMonths = Array.from({ length: lookBack }, (_, i) => addMonths(month, i - lookBack));
  const build = (category: Category, percent: number): BenchmarkRow => {
    const current = months.get(month)?.get(category)?.total ?? 0;
    const prior = priorMonths.map((m) => months.get(m)?.get(category)?.total ?? 0);
    const average = rollingAverage(prior, divisor);
    return {
      category,
      current,
      average,
      change: changeLabel(current, average),
      percent,
      subcategories: partsOf(months, month, category),
    };
  };
  const ranked = rankMonth(months, month).filter((row) => isTooLarge(row.amount) || row.amount > 0);
  const rankedRows = ranked.map((row) => build(row.category, row.percent));
  const inRanking = new Set(ranked.map((row) => row.category));
  const zeroRows = input.categories
    .filter((c) => c.parentId === null && c.kind === kind && !inRanking.has(c))
    .map((c) => build(c, 0))
    .filter(
      (row) =>
        row.current !== 0 || (row.average !== null && (isTooLarge(row.average) || row.average > 0)),
    );
  zeroRows.sort(
    (a, b) => byAmountDesc(a.average ?? 0, b.average ?? 0) || byOrder(a.category, b.category),
  );
  return [...rankedRows, ...zeroRows];
}

/** The currencies of the groups' Entries of one side, most Entries first, ties A to Z. */
export function categoryCurrencies(
  groups: readonly CategoryMonthGroup[],
  kind: CategoryKind,
): CurrencyCode[] {
  const counts = new Map<CurrencyCode, number>();
  for (const group of groups) {
    if (sideOfGroup(group)?.side !== kind || group.purchaseTax === true) continue;
    counts.set(group.currency, (counts.get(group.currency) ?? 0) + group.count);
  }
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([currency]) => currency);
}

export interface CategoryTiles {
  /** The month's net across every main Category of the kind, Refunds included (the Summary's figure). */
  readonly total: TotalAmount;
  /** The first ranked row, or null when nothing was spent (earned). */
  readonly biggest: BenchmarkRow | null;
  /** The row furthest above an average above 0 in money (D6, D13), or null when none is above. */
  readonly mostAbove: { readonly row: BenchmarkRow; readonly above: number } | null;
}

/** The three tiles of the Category report (D6); `months` and `month` give the total, listed or not. */
export function categoryTiles(
  rows: readonly BenchmarkRow[],
  months: CategoryMonths,
  month: CivilDate,
): CategoryTiles {
  const first = rows[0];
  let mostAbove: CategoryTiles['mostAbove'] = null;
  for (const row of rows) {
    // An average of 0 or less is no base (D13): such a row reads "new", never "above average".
    if (isTooLarge(row.current) || row.average === null || isTooLarge(row.average)) continue;
    if (row.average <= 0) continue;
    const above = row.current - row.average;
    if (above > 0 && (mostAbove === null || above > mostAbove.above)) mostAbove = { row, above };
  }
  return {
    total: sumTotals([...(months.get(month)?.values() ?? [])].map((sum) => sum.total)),
    biggest: first !== undefined && (isTooLarge(first.current) || first.current > 0) ? first : null,
    mostAbove,
  };
}
