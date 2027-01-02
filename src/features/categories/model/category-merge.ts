import {
  type Category,
  categoryPathLabel,
  checkCategoryMerge,
  isSubcategory,
  mainCategoryChoices,
  subcategoryChoices,
} from '@/domain';

/** One picker row: a valid merge target and how it reads. */
export interface MergeTargetChoice {
  readonly category: Category;
  readonly label: string;
}

/** A main Category reads as its name; a Subcategory as `[Parent] → [Sub]` (OD2). */
export function mergeCategoryLabel(category: Category, categories: readonly Category[]): string {
  if (!isSubcategory(category)) return category.name;
  // The Subcategory reads by its own name even when the list does not hold it.
  const known = categories.some((c) => c.id === category.id)
    ? categories
    : [...categories, category];
  return categoryPathLabel(category.parentId, category.id, known, ' → ') ?? category.name;
}

/** The Categories `source` can merge into: same Kind and level, in list order. */
export function categoryMergeTargets(
  source: Category,
  categories: readonly Category[],
): MergeTargetChoice[] {
  const mains = mainCategoryChoices(categories, source.kind, null);
  const candidates = isSubcategory(source)
    ? mains.flatMap((main) => subcategoryChoices(categories, main.id, null))
    : mains;
  return candidates
    .filter((candidate) => checkCategoryMerge(source, candidate, categories).ok)
    .map((category) => ({ category, label: mergeCategoryLabel(category, categories) }));
}

/**
 * What a search of the targets looks in: the targets, with the Subcategories of a main one or the
 * main Category of a Subcategory. Never `source`, nor what stands under it.
 */
export function categoryMergeSearchIn(
  source: Category,
  targets: readonly MergeTargetChoice[],
  categories: readonly Category[],
): Category[] {
  const ids = new Set(targets.map(({ category }) => category.id));
  const parents = new Set(targets.map(({ category }) => category.parentId));
  return categories.filter((c) => {
    if (ids.has(c.id)) return true;
    if (isSubcategory(source)) return parents.has(c.id);
    return c.parentId !== null && ids.has(c.parentId) && !c.isArchived;
  });
}
