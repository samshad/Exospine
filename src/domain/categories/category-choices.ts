import type { CategoryKind } from '../entries/entry-facts';
import { type Category, type CategoryId, selectableCategories, subcategoriesOf } from './category';

/** Categories in list order. */
export const bySortOrder = (a: Category, b: Category): number => a.sortOrder - b.sortOrder;

/**
 * Main Categories of one Kind, in list order. An archived one shows only while
 * it is the `chosen` value, which must stay visible.
 */
export function mainCategoryChoices(
  categories: readonly Category[],
  kind: CategoryKind,
  chosen: CategoryId | null,
): Category[] {
  return selectableCategories(categories, chosen)
    .filter((category) => category.parentId === null && category.kind === kind)
    .toSorted(bySortOrder);
}

/** Subcategories of the chosen Category, in list order; an archived one shows only while chosen. */
export function subcategoryChoices(
  categories: readonly Category[],
  parentId: CategoryId | null,
  chosen: CategoryId | null,
): Category[] {
  if (parentId === null) return [];
  return subcategoriesOf(parentId, selectableCategories(categories, chosen)).toSorted(bySortOrder);
}
