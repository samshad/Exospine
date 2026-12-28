import type { Category, CategoryId } from '../categories/category';
import { type TotalAmount, totalFromBigInt } from '../money/total-amount';
import { bySortOrder } from '../sort-order';
import { countedAmount } from './counted-amount';
import { toCountableEntry, type Entry } from './entry';
import type { CategoryKind } from './entry-facts';
import { isRefund, sideOf } from './refund';
import { sharePercents } from './share-percents';

export interface BreakdownRow {
  readonly category: Category;
  /** Signed: below zero when the Category's Refunds are larger than the rest. Never 0. */
  readonly amount: TotalAmount;
  /** Whole number; the rows above zero add up to exactly 100, a row below zero has 0. */
  readonly percent: number;
}

/** The main Category of a Category: itself, or its parent when it is a Subcategory (itself if the parent is unknown). */
export function mainCategoryOf(own: Category, byId: ReadonlyMap<CategoryId, Category>): Category {
  return own.parentId === null ? own : (byId.get(own.parentId) ?? own);
}

/** Per main Category of one side, largest first; Posted Entries that count as Income or Expense (`sideOf`), Refunds subtract. */
export function categoryBreakdown(
  entries: readonly Entry[],
  categories: readonly Category[],
  side: CategoryKind,
): BreakdownRow[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const sums = new Map<Category, bigint>();
  for (const e of entries) {
    if (e.categoryId === null || e.status !== 'posted') continue;
    const own = byId.get(e.categoryId);
    if (own === undefined) continue;
    const main = mainCategoryOf(own, byId);
    const facts = toCountableEntry(e, own.kind);
    if (sideOf(facts) !== side) continue;
    const sign = isRefund(facts) ? -1n : 1n;
    sums.set(main, (sums.get(main) ?? 0n) + sign * BigInt(countedAmount(e)));
  }
  return rankBreakdown(sums);
}

const size = (amount: bigint): bigint => (amount < 0n ? -amount : amount);

/**
 * Ranks per-Category sums, so the rows add up to the total: only a sum of exactly 0 is left out.
 * Rows above zero come first, largest first, and their shares sum to 100; then the rows below zero
 * with a share of 0, the largest refund first. Ties go by `sortOrder`, then id.
 */
export function rankBreakdown(sums: ReadonlyMap<Category, bigint>): BreakdownRow[] {
  const rows = [...sums].filter(([, amount]) => amount !== 0n);
  rows.sort(
    ([a, x], [b, y]) =>
      Number(y > 0n) - Number(x > 0n) ||
      (x === y ? 0 : size(x) > size(y) ? -1 : 1) ||
      bySortOrder(a, b),
  );
  // The rows above zero lead, so their shares keep the same places.
  const percents = sharePercents(rows.flatMap(([, amount]) => (amount > 0n ? [amount] : [])));
  return rows.map(([category, amount], i) => ({
    category,
    amount: totalFromBigInt(amount),
    percent: percents[i] ?? 0,
  }));
}
