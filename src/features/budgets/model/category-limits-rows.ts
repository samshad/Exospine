import {
  allocatedCategories,
  allocatedSum,
  type Budget,
  type BudgetLimit,
  bySortOrder,
  type Category,
  type CategoryId,
  categoriesInScope,
  type CurrencyInfo,
  formatAmount,
  isTooLarge,
  type LimitMode,
  limitBase,
  limitMoney,
  limitOf,
  limitOverParent,
  type NumberMarks,
  ratioOf,
  shareText,
  subcategoriesOf,
  type TotalAmount,
  withoutHidden,
} from '@/domain';

import type { LimitEditing } from './category-limits-data';
import { allocatedText, NO_LIMIT_TEXT } from './category-limits-text';

/** How the page writes money and percents (the hook fills it from the person's settings). */
export interface LimitsFormat {
  readonly money: (amount: TotalAmount) => string;
  readonly marks: NumberMarks;
}

export interface LimitRowModel {
  readonly id: CategoryId;
  readonly name: string;
  readonly hasLimit: boolean;
  /** "No limit", the amount, or "25% of $400.00" in Percent mode. */
  readonly text: string;
}

export interface LimitCardModel {
  readonly main: LimitRowModel;
  readonly subs: readonly LimitRowModel[];
  /** The Subcategory limits add up to more than this Category's own limit (story 74). */
  readonly overParent: boolean;
}

export interface AllocatedModel {
  /** "Allocated · $350.00 / $400.00", or "Allocated · 87.5% / 100%" in Percent mode. */
  readonly text: string;
  /** Whole percent of the Budget amount allocated; null when it has no share. */
  readonly ratio: number | null;
  readonly over: boolean;
}

export interface LimitsPageModel {
  readonly cards: readonly LimitCardModel[];
  readonly allocated: AllocatedModel;
}

function rowOf(
  budget: Budget,
  limits: readonly BudgetLimit[],
  category: Category,
  format: LimitsFormat,
): LimitRowModel {
  const limit = limitOf(limits, category.id);
  const base = { id: category.id, name: category.name };
  if (limit === undefined) return { ...base, hasLimit: false, text: NO_LIMIT_TEXT };
  // A stored 0 reads as no limit but stays removable (story 70).
  if ((limit.limitAmount ?? limit.limitShare ?? 0) === 0) {
    return { ...base, hasLimit: true, text: NO_LIMIT_TEXT };
  }
  if (budget.limitMode === 'fixed') {
    return { ...base, hasLimit: true, text: format.money(limitMoney(limit, budget.amount)) };
  }
  const of = format.money(limitBase(budget, limits, category));
  return {
    ...base,
    hasLimit: true,
    text: `${shareText(limit.limitShare ?? 0, format.marks)} of ${of}`,
  };
}

/** The stored shares of the Categories the Allocated sum counts, added up as the person typed them (story 73). */
function storedShares(
  budget: Budget,
  limits: readonly BudgetLimit[],
  categories: readonly Category[],
): number {
  return allocatedCategories(budget, categories).reduce(
    (sum, category) => sum + (limitOf(limits, category.id)?.limitShare ?? 0),
    0,
  );
}

function allocatedOf(
  budget: Budget,
  limits: readonly BudgetLimit[],
  categories: readonly Category[],
  format: LimitsFormat,
): AllocatedModel {
  const sum = allocatedSum(budget, limits, categories);
  const over = isTooLarge(sum) || sum > budget.amount;
  const percent = isTooLarge(sum)
    ? format.money(sum)
    : shareText(storedShares(budget, limits, categories), format.marks);
  const text =
    budget.limitMode === 'fixed'
      ? allocatedText(format.money(sum), format.money(budget.amount))
      : allocatedText(percent, '100%');
  return { text, ratio: ratioOf(budget, sum), over };
}

/** How the page writes money: the Budget's currency through `write`, or nothing before it loads. */
export function limitsFormat(
  info: CurrencyInfo | null,
  marks: NumberMarks,
  write: (amount: TotalAmount, info: CurrencyInfo) => string,
): LimitsFormat {
  return { marks, money: (amount) => (info === null ? '' : write(amount, info)) };
}

/** The dialog's subject: the Category being edited with its limit and starting text, or null. */
export function limitEditing(
  categories: readonly Category[],
  limits: readonly BudgetLimit[] | undefined,
  editingId: CategoryId | null,
  mode: LimitMode,
  info: CurrencyInfo | null,
  marks: NumberMarks,
): LimitEditing | null {
  const category = categories.find((candidate) => candidate.id === editingId);
  if (category === undefined || info === null) return null;
  const limit = limitOf(limits ?? [], category.id);
  return { category, limit, draft: limitDraft(limit, mode, info, marks) };
}

/** The cards: each main Category in scope with its Subcategories, and the Allocated bar. */
export function limitsPage(
  budget: Budget,
  limits: readonly BudgetLimit[],
  categories: readonly Category[],
  format: LimitsFormat,
  // Leaves out cards only: the sums count every Category.
  hidden: ReadonlySet<CategoryId> = new Set(),
): LimitsPageModel {
  const shown = (category: Category) =>
    !category.isArchived || limitOf(limits, category.id) !== undefined;
  const inScope = withoutHidden(categoriesInScope(budget, categories), hidden).filter(shown);
  const cards = inScope
    .filter((category) => category.parentId === null)
    .toSorted(bySortOrder)
    .map((main) => ({
      main: rowOf(budget, limits, main, format),
      subs: subcategoriesOf(main.id, inScope)
        .toSorted(bySortOrder)
        .map((sub) => rowOf(budget, limits, sub, format)),
      overParent: limitOverParent(budget, limits, categories, main.id),
    }));
  return { cards, allocated: allocatedOf(budget, limits, categories, format) };
}

/** What the dialog's field starts with: the stored limit as the person would type it, or blank. */
export function limitDraft(
  limit: BudgetLimit | undefined,
  mode: LimitMode,
  currency: CurrencyInfo,
  marks: NumberMarks,
): string {
  if (limit === undefined) return '';
  if (mode === 'fixed') return formatAmount(limit.limitAmount ?? 0, currency, marks);
  return shareText(limit.limitShare ?? 0, marks).replace('%', '');
}
