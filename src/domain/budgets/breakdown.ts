import type { Category, CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import { sharePercents } from '../entries/share-percents';
import type { MinorUnits } from '../money/money';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { addToSum, totalFromSum, type RunningSum, type TotalAmount } from '../money/total-amount';
import { bySortOrder } from '../sort-order';
import type { Budget } from './budget';
import { limitBase, limitCoversCategories, limitMoney, limitOf } from './category-limits';
import type { BudgetLimit } from './limit';
import { categoriesInScope } from './limit-scope';

/** Which part of a Budget's counted Entries a breakdown row stands for. */
export interface BreakdownSlice {
  /** `null` is Uncategorised. */
  readonly category: CategoryId | null;
  /** `'all'` is the main Category with its Subcategories (the main row). */
  readonly sub: CategoryId | 'all';
}

/** One counted total per Category (the database row): Posted counted Entries, Side-signed. */
export interface CategoryTotal {
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
  readonly entries: number;
  readonly total: TotalAmount;
}

/** One counted total per day of a Budget period. */
export interface DayTotal {
  readonly day: CivilDate;
  readonly entries: number;
  readonly total: TotalAmount;
}

export interface BudgetBreakdownRow {
  readonly key: string;
  readonly slice: BreakdownSlice;
  readonly name: string;
  readonly colour: number | null;
  readonly depth: 0 | 1;
  readonly entries: number;
  readonly amount: TotalAmount;
  /** Whole number; the main and Uncategorised rows with a positive total sum to exactly 100. */
  readonly percent: number;
  readonly limit: MinorUnits | null;
}

export interface BudgetBreakdown {
  readonly rows: BudgetBreakdownRow[];
  /** Every counted total together. */
  readonly total: TotalAmount;
  /** Empty rows (a limit, no Entries) that exist, shown or not. */
  readonly emptyCount: number;
}

export interface BreakdownInput {
  readonly budget: Budget;
  readonly categories: readonly Category[];
  readonly limits: readonly BudgetLimit[];
  readonly totals: readonly CategoryTotal[];
  readonly showSubcategories: boolean;
  readonly showEmpty: boolean;
}

/** The name of the row for Entries with no Category. */
export const UNCATEGORISED_TEXT = 'Uncategorised';

interface Sum {
  entries: number;
  sum: RunningSum;
}

const sumOf = (parts: readonly CategoryTotal[]): Sum =>
  parts.reduce<Sum>(
    (acc, t) => ({ entries: acc.entries + t.entries, sum: addToSum(acc.sum, t.total) }),
    { entries: 0, sum: 0n },
  );

const exact = (sum: RunningSum): bigint => (typeof sum === 'bigint' ? sum : 0n);
const bigger = (a: bigint, b: bigint): number => (a === b ? 0 : a > b ? -1 : 1);

interface Draft {
  readonly row: Omit<BudgetBreakdownRow, 'percent'>;
  readonly value: bigint;
  readonly sortOrder: number;
  readonly id: CategoryId;
}

/** The rows of the Category breakdown (stories 97, 98): see plan M3.2c §4 CC3. */
export function breakdownRows(input: BreakdownInput): BudgetBreakdown {
  const { budget, categories, limits, totals, showSubcategories, showEmpty } = input;
  const inScope = new Set(categoriesInScope(budget, categories).map((c) => c.id));
  const limitFor = (c: Category): MinorUnits | null => {
    const own = limitOf(limits, c.id);
    return own === undefined ? null : limitMoney(own, limitBase(budget, limits, c));
  };
  const draft = (c: Category, depth: 0 | 1, parts: readonly CategoryTotal[]): Draft => {
    const { entries, sum } = sumOf(parts);
    return {
      row: {
        key: depth === 0 ? `main:${c.id}` : `sub:${c.id}`,
        slice: {
          category: depth === 0 ? c.id : (c.parentId ?? c.id),
          sub: depth === 0 ? 'all' : c.id,
        },
        name: c.name,
        colour: c.colour,
        depth,
        entries,
        amount: totalFromSum(sum),
        limit: limitFor(c),
      },
      value: exact(sum),
      sortOrder: c.sortOrder,
      id: c.id,
    };
  };
  const isEmpty = (d: Draft): boolean =>
    d.row.entries === 0 && d.row.limit !== null && inScope.has(d.id);

  const counted: { main: Draft; subs: Draft[]; emptySubs: Draft[] }[] = [];
  const empties: { main: Draft; subs: Draft[]; emptySubs: Draft[] }[] = [];
  for (const main of categories.filter((c) => c.parentId === null)) {
    const covers = limitCoversCategories(main.id, categories);
    const mainDraft = draft(
      main,
      0,
      totals.filter((t) => t.categoryId !== null && covers.includes(t.categoryId)),
    );
    const subDrafts = categories
      .filter((c) => c.parentId === main.id)
      .map((s) =>
        draft(
          s,
          1,
          totals.filter((t) => t.subcategoryId === s.id || t.categoryId === s.id),
        ),
      );
    const group = {
      main: mainDraft,
      subs: subDrafts.filter((d) => d.row.entries > 0),
      emptySubs: subDrafts.filter(isEmpty).sort(bySortOrder),
    };
    if (mainDraft.row.entries > 0) counted.push(group);
    else if (isEmpty(mainDraft) || (showSubcategories && group.emptySubs.length > 0)) {
      // A main with no Entries and no limit stays as a "No entries" header while a Subcategory has a limit.
      empties.push(group);
    }
  }
  const uncategorised = sumOf(totals.filter((t) => t.categoryId === null));
  const emptyCount =
    empties.filter((g) => isEmpty(g.main)).length +
    (showSubcategories ? counted.concat(empties).reduce((n, g) => n + g.emptySubs.length, 0) : 0);

  const byAmount = (a: Draft, b: Draft): number => bigger(a.value, b.value) || bySortOrder(a, b);
  counted.sort((a, b) => byAmount(a.main, b.main));
  empties.sort((a, b) => bySortOrder(a.main, b.main));

  const positive = (d: Draft): boolean => d.row.entries > 0 && d.value > 0n;
  const uncategorisedRaw = exact(uncategorised.sum);
  const uncategorisedValue =
    uncategorised.entries > 0 && uncategorisedRaw > 0n ? uncategorisedRaw : 0n;
  const setMains = counted.map((g) => g.main).filter(positive);
  const percents = sharePercents([...setMains.map((d) => d.value), uncategorisedValue]);
  const percentOf = new Map<string, number>(setMains.map((d, i) => [d.row.key, percents[i] ?? 0]));
  const positiveTotal = setMains.reduce((s, d) => s + d.value, 0n) + uncategorisedValue;
  const subPercent = (d: Draft): number =>
    d.value > 0n && positiveTotal > 0n
      ? Number(divideRoundHalfAwayFromZero(d.value * 100n, positiveTotal))
      : 0;

  const rows: BudgetBreakdownRow[] = [];
  const pushGroup = (g: (typeof counted)[number], showEmptySubs: boolean): void => {
    rows.push({ ...g.main.row, percent: percentOf.get(g.main.row.key) ?? 0 });
    if (!showSubcategories) return;
    const shown = showEmptySubs
      ? [...g.subs].sort(byAmount).concat(g.emptySubs)
      : [...g.subs].sort(byAmount);
    for (const s of shown) rows.push({ ...s.row, percent: subPercent(s) });
  };
  for (const g of counted) pushGroup(g, showEmpty);
  if (uncategorised.entries > 0) {
    rows.push({
      key: 'uncategorised',
      slice: { category: null, sub: 'all' },
      name: UNCATEGORISED_TEXT,
      colour: null,
      depth: 0,
      entries: uncategorised.entries,
      amount: totalFromSum(uncategorised.sum),
      percent: percents[setMains.length] ?? 0,
      limit: null,
    });
  }
  if (showEmpty) for (const g of empties) pushGroup(g, true);
  const all = sumOf(totals);
  return { rows, total: totalFromSum(all.sum), emptyCount };
}
