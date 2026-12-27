import { subcategoriesOf, type Category, type CategoryId } from '../categories/category';
import type { MinorUnits } from '../money/money';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { clampedMinorUnits, sumTotals, type TotalAmount } from '../money/total-amount';
import type { Budget } from './budget';
import type { BudgetLimit } from './limit';
import { categoriesInScope, inScopeItself } from './limit-scope';

/** The most a share can be, in basis points (100 is 1%): 1000%. */
export const LIMIT_SHARE_CAP = 100_000;

const BASIS_POINTS = 10_000n;

/** What a limit comes to against its base: the fixed amount, or the share of the base (half away from zero). */
export function limitMoney(
  limit: Pick<BudgetLimit, 'limitAmount' | 'limitShare'>,
  base: MinorUnits,
): MinorUnits {
  if (limit.limitAmount !== null) return limit.limitAmount;
  const share = BigInt(limit.limitShare ?? 0);
  return clampedMinorUnits(divideRoundHalfAwayFromZero(BigInt(base) * share, BASIS_POINTS));
}

/** The share, in basis points, that `money` is of `base`, held at the cap; a zero base gives 0. */
export function shareOfMoney(money: MinorUnits, base: MinorUnits): number {
  if (base === 0) return 0;
  const share = divideRoundHalfAwayFromZero(BigInt(money) * BASIS_POINTS, BigInt(base));
  return Number(share > BigInt(LIMIT_SHARE_CAP) ? BigInt(LIMIT_SHARE_CAP) : share);
}

/** The limit a Category has in the list, if any. */
export const limitOf = (
  limits: readonly BudgetLimit[],
  categoryId: CategoryId,
): BudgetLimit | undefined => limits.find((limit) => limit.categoryId === categoryId);

/**
 * What a Category's percent is taken of (02 §4.6.8): a Subcategory with a limited parent uses
 * the parent's limit money; a main Category, or a parent without a limit, uses the Budget amount.
 */
export function limitBase(
  budget: Pick<Budget, 'amount'>,
  limits: readonly BudgetLimit[],
  category: Pick<Category, 'parentId'>,
): MinorUnits {
  const parent = category.parentId === null ? undefined : limitOf(limits, category.parentId);
  return parent === undefined ? budget.amount : limitMoney(parent, budget.amount);
}

/** The Categories whose limits the Allocated sum counts (see `allocatedSum`). */
export function allocatedCategories(budget: Budget, categories: readonly Category[]): Category[] {
  const inScope = categoriesInScope(budget, categories);
  return inScope.flatMap((c) => {
    if (c.parentId !== null) return [];
    if (inScopeItself(budget, c)) return [c];
    return inScope.filter((sub) => sub.parentId === c.id);
  });
}

/**
 * The money allocated to main Categories in the Budget's scope (owner item 10). A main Category's
 * limit counts when the main Category itself is in scope; one in scope only through a named
 * Subcategory counts that Subcategory's limit instead. A limit on a Category of the other Side, or
 * out of scope, is kept but not counted (story 79).
 */
export function allocatedSum(
  budget: Budget,
  limits: readonly BudgetLimit[],
  categories: readonly Category[],
): TotalAmount {
  const parts = allocatedCategories(budget, categories).flatMap((c) => {
    const limit = limitOf(limits, c.id);
    return limit === undefined ? [] : [limitMoney(limit, limitBase(budget, limits, c))];
  });
  return sumTotals(parts);
}

/** Whether a parent's in-scope Subcategory limits add up to more than the parent's own limit (story 74). */
export function limitOverParent(
  budget: Budget,
  limits: readonly BudgetLimit[],
  categories: readonly Category[],
  parentId: CategoryId,
): boolean {
  const parent = limitOf(limits, parentId);
  if (parent === undefined) return false;
  const parentMoney = limitMoney(parent, budget.amount);
  const inScope = categoriesInScope(budget, categories);
  const subs = subcategoriesOf(parentId, inScope).flatMap((sub) => {
    const limit = limitOf(limits, sub.id);
    return limit === undefined ? [] : [limitMoney(limit, parentMoney)];
  });
  const sum = sumTotals(subs);
  return sum === 'too-large' || sum > parentMoney;
}

/**
 * The Categories whose Entries a limit counts (story 77): a main Category's limit counts its own
 * Entries plus its Subcategories', a Subcategory's limit only its own.
 */
export function limitCoversCategories(
  categoryId: CategoryId,
  categories: readonly Category[],
): CategoryId[] {
  const own = categories.find((c) => c.id === categoryId);
  if (own?.parentId !== null) return [categoryId];
  return [categoryId, ...subcategoriesOf(categoryId, categories).map((c) => c.id)];
}
