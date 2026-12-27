import type { Category, CategoryId } from '../categories/category';
import type { Budget } from './budget';
import { categoriesInScope } from './limit-scope';

/** The watched ids that still exist and are in the Budget's scope; the rest drop quietly (story 106). */
export function watchedIn(
  ids: readonly CategoryId[],
  categories: readonly Category[],
  budget: Budget,
): CategoryId[] {
  const inScope = new Set(categoriesInScope(budget, categories).map((c) => c.id));
  return ids.filter((id) => inScope.has(id));
}
