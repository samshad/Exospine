import { nameKey } from '../name-key';
import { err, ok, type Result } from '../result';
import { type Category, type CategoryId, isSubcategory, subcategoriesOf } from './category';
import { bySortOrder } from './category-choices';
import type { CategoryRemap } from './category-id-rewrite';
import type { PairRewrite } from './level-move';

export type CategoryMergeRefusal =
  | 'missing'
  | 'same-category'
  | 'target-under-source'
  | 'kind-differs'
  | 'level-differs'
  | 'target-archived';

export interface CategoryMergePair {
  readonly source: Category;
  readonly target: Category;
}

/**
 * Whether `source` can merge into `target` (02 §4.5.6). Both are looked up in `categories`, so the
 * check reads fresh rows. An archived source is allowed; an archived target is not.
 */
export function checkCategoryMerge(
  source: Category,
  target: Category,
  categories: readonly Category[],
): Result<CategoryMergePair, CategoryMergeRefusal> {
  const find = (c: Category) => categories.find((row) => row.id === c.id);
  const freshSource = find(source);
  const freshTarget = find(target);
  if (!freshSource || !freshTarget) return err('missing');
  if (freshSource.id === freshTarget.id) return err('same-category');
  if (freshTarget.parentId === freshSource.id) return err('target-under-source');
  if (freshSource.kind !== freshTarget.kind) return err('kind-differs');
  if (isSubcategory(freshSource) !== isSubcategory(freshTarget)) return err('level-differs');
  if (freshTarget.isArchived) return err('target-archived');
  return ok({ source: freshSource, target: freshTarget });
}

/** A source Subcategory that merges into the target Subcategory with the same name. */
export interface SubcategoryJoin {
  readonly from: Category;
  readonly into: Category;
}

/** A source Subcategory that moves under the target, at this order. */
export interface SubcategoryMove {
  readonly subcategory: Category;
  readonly sortOrder: number;
}

export interface CategoryMergePlan {
  readonly source: Category;
  readonly target: Category;
  /** The Category itself for a main merge, its parent for a Subcategory merge. */
  readonly sourceMain: Category;
  readonly targetMain: Category;
  readonly joins: readonly SubcategoryJoin[];
  readonly moves: readonly SubcategoryMove[];
  readonly unarchiveIds: readonly CategoryId[];
  readonly removedIds: readonly CategoryId[];
  readonly remaps: readonly CategoryRemap[];
  readonly pairRewrite: PairRewrite | null;
}

/** What a merge does. Call after `checkCategoryMerge` accepted the pair. */
export function planCategoryMerge(
  source: Category,
  target: Category,
  categories: readonly Category[],
): CategoryMergePlan {
  if (isSubcategory(source)) {
    const mainOf = (c: Category) => categories.find((row) => row.id === c.parentId) ?? c;
    return {
      source,
      target,
      sourceMain: mainOf(source),
      targetMain: mainOf(target),
      joins: [],
      moves: [],
      unarchiveIds: [],
      removedIds: [source.id],
      remaps: [],
      pairRewrite: {
        match: { column: 'subcategory', id: source.id },
        to: { categoryId: target.parentId ?? target.id, subcategoryId: target.id },
      },
    };
  }
  const targetSubs = subcategoriesOf(target.id, categories);
  const joins: SubcategoryJoin[] = [];
  const moving: Category[] = [];
  for (const sub of subcategoriesOf(source.id, categories).toSorted(bySortOrder)) {
    const into = targetSubs.find((t) => nameKey(t.name) === nameKey(sub.name));
    if (into) joins.push({ from: sub, into });
    else moving.push(sub);
  }
  const first = Math.max(-1, ...targetSubs.map((t) => t.sortOrder)) + 1;
  return {
    source,
    target,
    sourceMain: source,
    targetMain: target,
    joins,
    moves: moving.map((subcategory, i) => ({ subcategory, sortOrder: first + i })),
    unarchiveIds: joins
      .filter((j) => j.into.isArchived && !j.from.isArchived)
      .map((j) => j.into.id),
    removedIds: [...joins.map((j) => j.from.id), source.id],
    remaps: [
      { column: 'category', from: source.id, to: target.id },
      ...joins.map((j) => ({ column: 'subcategory' as const, from: j.from.id, to: j.into.id })),
    ],
    pairRewrite: null,
  };
}
