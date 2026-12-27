import type { BudgetLimit } from '../budgets/limit';
import type { DeleteTarget } from '../recently-deleted/bundle';
import type { SavedTitle } from '../saved-titles/saved-title';
import { type Category, isSubcategory, subcategoriesOf } from './category';

export type CategoryDeleteTarget = Extract<DeleteTarget, { type: 'category' }>;

/** The Saved Titles a Category carries: a main takes those on it, a Subcategory those naming it. */
export function categorySavedTitles(
  category: Category,
  savedTitles: readonly SavedTitle[],
): SavedTitle[] {
  const isSub = isSubcategory(category);
  return savedTitles.filter((t) =>
    isSub ? t.subcategoryId === category.id : t.categoryId === category.id,
  );
}

/**
 * What a Category delete removes (02 §4.5): a main Category brings its Subcategories and the
 * Saved Titles on it; a Subcategory brings the Saved Titles that name it. `limits` are the Category
 * Limits on the Category and its Subcategories (they leave with it; a Budget does not block it).
 */
export function categoryDeleteTarget(
  category: Category,
  categories: readonly Category[],
  savedTitles: readonly SavedTitle[],
  limits: readonly BudgetLimit[],
): CategoryDeleteTarget {
  const isSub = isSubcategory(category);
  const subcategories = isSub ? [] : subcategoriesOf(category.id, categories);
  const ids = new Set<string>([category.id, ...subcategories.map((sub) => sub.id)]);
  return {
    type: 'category',
    category,
    subcategories,
    savedTitles: categorySavedTitles(category, savedTitles),
    limits: limits.filter((limit) => ids.has(limit.categoryId)),
  };
}
