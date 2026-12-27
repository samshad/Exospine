import type { Category } from '../categories/category';
import type { Budget } from './budget';

const named = (list: readonly string[], c: Category): boolean =>
  list.includes(c.id) || (c.parentId !== null && list.includes(c.parentId));

/**
 * Whether the Category itself is in the Budget's scope, on its Side and by the lists alone (a main
 * Category in scope only because one of its Subcategories is named is not). A Manual Budget uses
 * every Category of its Side.
 */
export function inScopeItself(budget: Budget, category: Category): boolean {
  if (category.kind !== budget.side) return false;
  if (budget.kind === 'manual') return true;
  if (named(budget.excludedCategoryIds, category)) return false;
  return budget.includedCategoryIds.length === 0 || named(budget.includedCategoryIds, category);
}

/**
 * The Categories a Budget can carry limits for: its Side's Categories, narrowed by the include and
 * exclude lists (an Entry matches a list by its Category or its Subcategory, as in `budgetCounts`).
 * A main Category is also in scope when one of its Subcategories is the one named.
 */
export function categoriesInScope(budget: Budget, categories: readonly Category[]): Category[] {
  const ofSide = categories.filter((c) => c.kind === budget.side);
  if (budget.kind === 'manual') return ofSide;
  return ofSide.filter((c) => {
    if (named(budget.excludedCategoryIds, c)) return false;
    if (inScopeItself(budget, c)) return true;
    return (
      c.parentId === null &&
      ofSide.some((s) => s.parentId === c.id && named(budget.includedCategoryIds, s))
    );
  });
}
