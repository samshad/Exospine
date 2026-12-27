import type { RemovedRow } from './bundle';
import type { ItemPayload, RecentlyDeletedItem } from './item';

/** The Budget variant of a delete target: the Budget, its limits and the Entry links it clears. */
export type BudgetDeleteTarget = Extract<ItemPayload, { type: 'budget' }>;

/** What a delete action of one item shows in Recently Deleted, before the ids and stamps. */
export type BinShape = Omit<
  RecentlyDeletedItem,
  'id' | 'groupId' | 'deletedAt' | 'createdAt' | 'updatedAt'
>;

/** The Item ID of a Category Limit's Delete Marker: its Budget and Category (02 §5.2.5). */
export const limitRowId = (budgetId: string, categoryId: string): string =>
  `${budgetId}:${categoryId}`;

/** The removed row of one Category Limit. Its delete statement stamps the marker in SQL. */
export function limitRemovedRow(budgetId: string, categoryId: string): RemovedRow {
  return { table: 'budget_category_limits', id: limitRowId(budgetId, categoryId), updatedAt: 0 };
}

/** The rows a Category delete removes beyond its own: one marker per Category Limit on it. */
export const categoryLimitRows = (
  target: Extract<ItemPayload, { type: 'category' }>,
): RemovedRow[] => target.limits.map((limit) => limitRemovedRow(limit.budgetId, limit.categoryId));

/** The rows a Budget delete removes: the Budget; its limits ride in the Budget's own marker. */
export function budgetRemovedRows(target: BudgetDeleteTarget): RemovedRow[] {
  return [{ table: 'budgets', id: target.budget.id, updatedAt: 0 }];
}

/** The Recently Deleted item of a deleted Budget. */
export function describeBudget(target: BudgetDeleteTarget): BinShape {
  return {
    amountMinor: target.budget.amount,
    currency: target.budget.currency,
    entryDate: null,
    itemType: 'budget',
    itemId: target.budget.id,
    payload: target,
    title: target.budget.name,
    accountIds: [...target.budget.accountIds],
    categoryIds: [
      ...new Set([
        ...target.budget.includedCategoryIds,
        ...target.budget.excludedCategoryIds,
        ...target.limits.map((limit) => limit.categoryId),
      ]),
    ],
    bookIds: [target.budget.bookId],
  };
}
