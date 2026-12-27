import type { Category } from '../categories/category';
import type { MinorUnits } from '../money/money';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { clampedMinorUnits } from '../money/total-amount';
import type { Budget, LimitMode } from './budget';
import { limitBase, limitMoney, limitOf, shareOfMoney } from './category-limits';
import type { BudgetLimit } from './limit';

/**
 * Limits that come back to a Budget, each in the mode it is in now (#700). One that fits is
 * returned as it is; another is converted beside the live limits, so a Subcategory is taken of its
 * main Category's money. `categories` lists both the live Categories and the ones coming back.
 */
export function limitsInMode(
  budget: Pick<Budget, 'amount' | 'limitMode'>,
  back: readonly BudgetLimit[],
  live: readonly BudgetLimit[],
  categories: readonly Category[],
): BudgetLimit[] {
  const fits = (limit: BudgetLimit) =>
    (limit.limitAmount !== null) === (budget.limitMode === 'fixed');
  if (back.every(fits)) return [...back];
  const all = convertLimits(budget, [...live, ...back], categories, budget.limitMode);
  return back.map((limit) => (fits(limit) ? limit : (limitOf(all, limit.categoryId) ?? limit)));
}

/**
 * A limit's amount in a currency of `to` decimals that was stored in one of `from`: the same number,
 * not the same Minor Units (#700). Half away from zero; a limit above 0 stays at least 1, and one
 * too large is held at the largest amount. `limitsInCurrency` in `src/db` is its SQL twin.
 */
export function limitInDecimals(amount: MinorUnits, from: number, to: number): MinorUnits {
  if (amount === 0) return amount;
  const scaled =
    to >= from
      ? BigInt(amount) * 10n ** BigInt(to - from)
      : divideRoundHalfAwayFromZero(BigInt(amount), 10n ** BigInt(from - to));
  return clampedMinorUnits(scaled < 1n ? 1n : scaled);
}

/**
 * Switches every limit to the other mode (02 §4.6.8): main Categories first, then Subcategories
 * against their parent's converted money. Half away from zero; a zero base gives 0 and keeps the
 * row; a share over the cap stores the cap. A limit whose Category is not listed counts as a main one.
 */
export function convertLimits(
  budget: Pick<Budget, 'amount'>,
  limits: readonly BudgetLimit[],
  categories: readonly Category[],
  toMode: LimitMode,
): BudgetLimit[] {
  const parentOf = (limit: BudgetLimit) =>
    categories.find((c) => c.id === limit.categoryId) ?? { parentId: null };
  const convertOne = (limit: BudgetLimit, now: readonly BudgetLimit[]): BudgetLimit => {
    const money = limitMoney(limit, limitBase(budget, limits, parentOf(limit)));
    if (toMode === 'fixed') return { ...limit, limitAmount: money, limitShare: null };
    const share = shareOfMoney(money, limitBase(budget, now, parentOf(limit)));
    return { ...limit, limitAmount: null, limitShare: share };
  };
  const isMain = (limit: BudgetLimit): boolean => parentOf(limit).parentId === null;
  const mains = limits.filter(isMain).map((limit) => convertOne(limit, limits));
  const subs = limits.filter((l) => !isMain(l)).map((limit) => convertOne(limit, mains));
  return [...mains, ...subs];
}
