import { type Category, type CategoryId, subcategoriesOf } from './category';

export interface CategoryArchivePlan {
  readonly categoryId: CategoryId;
  readonly subcategoryIds: readonly CategoryId[];
}

/** Archiving a main also archives its Subcategories that are not archived yet. */
export function planCategoryArchive(
  category: Category,
  categories: readonly Category[],
): CategoryArchivePlan {
  const subcategoryIds = subcategoriesOf(category.id, categories)
    .filter((c) => !c.isArchived)
    .map((c) => c.id);
  return { categoryId: category.id, subcategoryIds };
}

/**
 * The ids to unarchive. A main brings back all its archived Subcategories; a
 * Subcategory brings back its parent when that is archived.
 */
export function planCategoryUnarchive(
  category: Category,
  categories: readonly Category[],
): readonly CategoryId[] {
  if (category.parentId === null) {
    const subs = subcategoriesOf(category.id, categories).filter((c) => c.isArchived);
    return [category.id, ...subs.map((c) => c.id)];
  }
  const parent = categories.find((c) => c.id === category.parentId);
  return parent?.isArchived ? [category.id, parent.id] : [category.id];
}
