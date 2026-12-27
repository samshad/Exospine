import type { Category, BudgetLimit, MinorUnits } from '../..';
import { budgetId, catId, money } from './budget-fixtures';

export function cat(id: string, over: Partial<Category> = {}): Category {
  return {
    id: catId(id),
    name: id,
    kind: 'expense',
    parentId: null,
    colour: null,
    icon: null,
    emoji: null,
    sortOrder: 0,
    isArchived: false,
    ...over,
  };
}

export const sub = (id: string, parent: string, over: Partial<Category> = {}): Category =>
  cat(id, { parentId: catId(parent), ...over });

export const fixedLimit = (category: string, amount: number): BudgetLimit => ({
  budgetId: budgetId('bud1'),
  categoryId: catId(category),
  limitAmount: money(amount),
  limitShare: null,
});

export const shareLimit = (category: string, share: number): BudgetLimit => ({
  budgetId: budgetId('bud1'),
  categoryId: catId(category),
  limitAmount: null,
  limitShare: share,
});

export const units = (n: number): MinorUnits => money(n);
