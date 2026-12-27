import type { Budget } from '../budgets/budget';
import type { BudgetLimit } from '../budgets/limit';
import type { Entry } from '../entries/entry';
import type { CategoryKind } from '../entries/entry-facts';
import { isRefundOf } from '../entries/refund';
import type { GuardedEntry } from '../tax/filed-return';
import { type Category, subcategoriesOf } from './category';

/** What the dialog counts and what the filed-return guard reads. */
export type KindSwitchEntry = Pick<Entry, keyof GuardedEntry>;

export interface KindSwitchImpact {
  readonly to: CategoryKind;
  readonly becomeRefunds: number;
  readonly refundsBecomeOrdinary: number;
  readonly subcategories: number;
  /** Live Budgets whose lists or limits name the Category or one of its Subcategories (story 87). */
  readonly budgets: number;
}

export const oppositeKind = (kind: CategoryKind): CategoryKind =>
  kind === 'expense' ? 'income' : 'expense';

/** What switching a Category's Kind changes: Entries flip between ordinary and Refund. */
export function kindSwitchImpact(
  category: Category,
  categories: readonly Category[],
  entries: readonly KindSwitchEntry[],
  budgets: readonly Budget[],
  limits: readonly BudgetLimit[],
): KindSwitchImpact {
  const to = oppositeKind(category.kind);
  let becomeRefunds = 0;
  let refundsBecomeOrdinary = 0;
  for (const entry of entries) {
    const names = entry.categoryId === category.id || entry.subcategoryId === category.id;
    if (!names || entry.kind !== 'standard') continue;
    if (isRefundOf(to, entry.direction, entry.amount)) becomeRefunds += 1;
    else if (isRefundOf(category.kind, entry.direction, entry.amount)) refundsBecomeOrdinary += 1;
  }
  const subs = subcategoriesOf(category.id, categories);
  const named = new Set<string>([category.id, ...subs.map((sub) => sub.id)]);
  const limited = new Set(limits.filter((l) => named.has(l.categoryId)).map((l) => l.budgetId));
  const budgetCount = budgets.filter(
    (budget) =>
      limited.has(budget.id) ||
      [...budget.includedCategoryIds, ...budget.excludedCategoryIds].some((id) => named.has(id)),
  ).length;
  return {
    to,
    becomeRefunds,
    refundsBecomeOrdinary,
    subcategories: subs.length,
    budgets: budgetCount,
  };
}

export const hasKindSwitchImpact = (impact: KindSwitchImpact): boolean =>
  impact.becomeRefunds > 0 || impact.refundsBecomeOrdinary > 0 || impact.subcategories > 0;
