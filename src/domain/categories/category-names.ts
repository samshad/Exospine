import { nameKey } from '../name-key';
import type { Category, CategoryId } from './category';

/** A Category's name and place, before it is saved; `id` is null for a new one. */
export interface CategoryNameDraft {
  readonly id: CategoryId | null;
  readonly name: string;
  readonly parentId: CategoryId | null;
}

/**
 * The Category that already has this name, or null. A main name is unique across
 * both Kinds; a Subcategory name is unique under its parent. Archived ones count.
 */
export function findCategoryNameClash(
  draft: CategoryNameDraft,
  categories: readonly Category[],
): Category | null {
  const key = nameKey(draft.name);
  return (
    categories.find(
      (c) => c.id !== draft.id && c.parentId === draft.parentId && nameKey(c.name) === key,
    ) ?? null
  );
}
