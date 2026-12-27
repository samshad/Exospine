import type { IdRemap } from '../accounts/id-remap';
import type { Budget } from '../budgets/budget';
import { limitOf } from '../budgets/category-limits';
import type { BudgetLimit } from '../budgets/limit';
import {
  type CategoryMergeContext,
  mergedBudgetLimits,
  mergedCategoryLists,
} from '../budgets/limit-merge';
import { describeBudget } from '../recently-deleted/bundle-budget';
import type { RecentlyDeletedItem } from '../recently-deleted/item';
import type { CategoryId } from './category';
import type { CategoryMergePlan } from './category-merge';
import { type CategoryIdRewrite, rewriteBinItemExceptBudget } from './category-id-rewrite';

/** The id each merged Category now has: the plan's remaps, or the one Subcategory merged. */
const mergedIds = (
  plan: CategoryIdRewrite,
  { source, target }: CategoryMergeContext,
): IdRemap<CategoryId>[] =>
  plan.pairRewrite === null ? [...plan.remaps] : [{ from: source.id, to: target.id }];

/** Whether `b` is the same limit as `a` (a missing `b` never is: each side holds one of the two). */
function sameLimit(a: BudgetLimit, b: BudgetLimit | undefined): boolean {
  if (b === undefined) return false;
  return a.limitAmount === b.limitAmount && a.limitShare === b.limitShare;
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/** A Budget and its limits after a Category merge; `changed` is what to write, `dropped` what to remove. */
export interface MergedBudget {
  readonly budget: Budget;
  readonly limits: readonly BudgetLimit[];
  readonly changed: readonly BudgetLimit[];
  readonly dropped: readonly CategoryId[];
}

/**
 * One Budget after merging a Category (02 §4.5.6): the include and exclude lists follow the ids,
 * and the source's limits (and its joined Subcategories') add to the target's; a moved
 * Subcategory's percent keeps its money under the new parent, capped (owner item 9). Without a
 * merge in `plan` (a Level move) the Budget comes back as it is.
 */
export function categoryMergeBudget(
  budget: Budget,
  limits: readonly BudgetLimit[],
  plan: CategoryIdRewrite,
): MergedBudget {
  const { source, target, joins, moves } = plan;
  if (source === undefined || target === undefined) {
    return { budget, limits, changed: [], dropped: [] };
  }
  const context = { source, target, joins: joins ?? [], moves: moves ?? [] };
  const { included, excluded } = mergedCategoryLists(budget, mergedIds(plan, context));
  const listsSame =
    sameList(included, budget.includedCategoryIds) &&
    sameList(excluded, budget.excludedCategoryIds);
  const next = mergedBudgetLimits(budget, limits, context);
  return {
    budget: listsSame
      ? budget
      : { ...budget, includedCategoryIds: included, excludedCategoryIds: excluded },
    limits: next,
    changed: next.filter((l) => !sameLimit(l, limitOf(limits, l.categoryId))),
    dropped: limits
      .filter((l) => limitOf(next, l.categoryId) === undefined)
      .map((l) => l.categoryId),
  };
}

/**
 * A Recently Deleted item after a Category merge: what a Level move rewrites, plus the Budget item,
 * whose lists and limits follow the merge (02 §4.5.6). A Level move never uses this, so the
 * Budget merge stays out of the main chunk.
 */
export function rewriteBinItem(
  item: RecentlyDeletedItem,
  plan: CategoryIdRewrite,
): RecentlyDeletedItem | null {
  const { payload } = item;
  if (payload.type !== 'budget') return rewriteBinItemExceptBudget(item, plan);
  const merged = categoryMergeBudget(payload.budget, payload.limits, plan);
  if (merged.budget === payload.budget && merged.changed.length + merged.dropped.length === 0) {
    return null;
  }
  const next = { ...payload, budget: merged.budget, limits: [...merged.limits] };
  return { ...item, payload: next, categoryIds: describeBudget(next).categoryIds };
}

/**
 * A Recently Deleted item after a merge (02 §4.5.6, §4.12.9). An Entry with no title of its own,
 * whose bin title is the source's main name, takes the target's main name (OD4).
 */
export function mergeBinItem(
  item: RecentlyDeletedItem,
  plan: CategoryMergePlan,
): RecentlyDeletedItem | null {
  const next = rewriteBinItem(item, plan);
  if (next?.payload.type !== 'entry') return next;
  const renamed = next.payload.entry.title === '' && item.title === plan.sourceMain.name;
  return renamed ? { ...next, title: plan.targetMain.name } : next;
}
