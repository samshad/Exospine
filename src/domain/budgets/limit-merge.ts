import type { IdRemap } from '../accounts/id-remap';
import type { Category, CategoryId } from '../categories/category';
import type { MinorUnits } from '../money/money';
import { clampedMinorUnits, sumTotals } from '../money/total-amount';
import type { Budget } from './budget';
import { limitBase, limitMoney, limitOf, shareOfMoney } from './category-limits';
import type { BudgetLimit } from './limit';

/**
 * The limit a Category keeps when another one's limit is merged into it (02 §4.5.6). The target's
 * mode wins: fixed amounts are summed and held at the largest amount; in percentage mode the
 * two limits' money is summed and the share recomputed against the target's base, capped.
 * `sourceBase` is what the source's own percent was taken of (the target's base when omitted).
 */
export function mergedLimit(
  source: BudgetLimit,
  target: BudgetLimit,
  base: MinorUnits,
  sourceBase: MinorUnits = base,
): BudgetLimit {
  const sum = clampedMinorUnits(
    sumTotals([limitMoney(source, sourceBase), limitMoney(target, base)]),
  );
  if (target.limitAmount !== null) return { ...target, limitAmount: sum, limitShare: null };
  return { ...target, limitAmount: null, limitShare: shareOfMoney(sum, base) };
}

/**
 * The Budget's include and exclude lists after merges: a source id moves to the target in the
 * list that held it, unless the target is already in either list (the target's own setting
 * wins); then the source id is simply dropped.
 */
export function mergedCategoryLists<T extends string>(
  budget: {
    readonly includedCategoryIds: readonly T[];
    readonly excludedCategoryIds: readonly T[];
  },
  remaps: readonly IdRemap<T>[],
): { included: T[]; excluded: T[] } {
  let included = [...budget.includedCategoryIds];
  let excluded = [...budget.excludedCategoryIds];
  for (const { from, to } of remaps) {
    const targetListed = included.includes(to) || excluded.includes(to);
    const move = (list: T[]): T[] =>
      list.flatMap((id) => (id !== from ? [id] : targetListed ? [] : [to]));
    included = move(included);
    excluded = move(excluded);
  }
  return { included, excluded };
}

type CategoryRef = Pick<Category, 'id' | 'parentId'>;

/**
 * What a Category merge adds to a rewrite so Budget limits and lists follow it (a merge plan
 * carries all of this; a Level move leaves it out and Budgets are untouched).
 */
export interface CategoryMergeContext {
  readonly source: CategoryRef;
  readonly target: CategoryRef;
  readonly joins: readonly { readonly from: CategoryRef; readonly into: CategoryRef }[];
  readonly moves: readonly { readonly subcategory: CategoryRef }[];
}

/** A limit taken against `oldBase` now taken against `newBase`: a percent keeps its money (capped). */
const rebased = (limit: BudgetLimit, oldBase: MinorUnits, newBase: MinorUnits): BudgetLimit =>
  limit.limitShare === null
    ? limit
    : { ...limit, limitShare: shareOfMoney(limitMoney(limit, oldBase), newBase) };

/** `from`'s limit becomes `into`'s: summed when `into` has one, else carried over. */
function absorbed(
  limits: readonly BudgetLimit[],
  from: CategoryId,
  into: CategoryId,
  oldBase: MinorUnits,
  newBase: MinorUnits,
): BudgetLimit | null {
  const own = limitOf(limits, from);
  if (own === undefined) return null;
  const existing = limitOf(limits, into);
  if (existing !== undefined) return mergedLimit(own, existing, newBase, oldBase);
  return { ...rebased(own, oldBase, newBase), categoryId: into };
}

/** The list without `dropped`, with `put` set in place of its own Category (added last when new). */
function withLimit(
  limits: readonly BudgetLimit[],
  dropped: CategoryId,
  put: BudgetLimit | null,
): BudgetLimit[] {
  const rest = limits.filter((l) => l.categoryId !== dropped && l.categoryId !== put?.categoryId);
  return put === null ? rest : [...rest, put];
}

/** One Budget's limits after a merge (02 §4.5.6, owner item 9); the same list when none changes. */
export function mergedBudgetLimits(
  budget: Pick<Budget, 'amount'>,
  limits: readonly BudgetLimit[],
  plan: CategoryMergeContext,
): readonly BudgetLimit[] {
  const { source, target } = plan;
  if (source.parentId !== null) {
    const oldBase = limitBase(budget, limits, source);
    const newBase = limitBase(budget, limits, target);
    return withLimit(limits, source.id, absorbed(limits, source.id, target.id, oldBase, newBase));
  }
  let next = withLimit(
    limits,
    source.id,
    absorbed(limits, source.id, target.id, budget.amount, budget.amount),
  );
  const parent = limitOf(next, target.id);
  const newBase = parent === undefined ? budget.amount : limitMoney(parent, budget.amount);
  for (const { from, into } of plan.joins) {
    const oldBase = limitBase(budget, limits, from);
    next = withLimit(next, from.id, absorbed(limits, from.id, into.id, oldBase, newBase));
  }
  for (const { subcategory } of plan.moves) {
    const own = limitOf(limits, subcategory.id);
    if (own === undefined) continue;
    const moved = rebased(own, limitBase(budget, limits, subcategory), newBase);
    next = next.map((l) => (l.categoryId === own.categoryId ? moved : l));
  }
  return next;
}
