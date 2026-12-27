import type { CategoryKind } from '../entries/entry-facts';
import { err, ok, type Result } from '../result';
import { type Category, type CategoryId, subcategoriesOf } from './category';
import { findCategoryNameClash } from './category-names';

/** `parentId` null makes the Category a main Category. */
export interface LevelMove {
  readonly categoryId: CategoryId;
  readonly parentId: CategoryId | null;
}

export type LevelMoveRefusal =
  | 'not-found'
  | 'no-change'
  | 'self-parent'
  | 'parent-missing'
  | 'parent-not-main'
  | 'has-subcategories'
  | 'name-taken';

export interface CategoryPair {
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
}

/**
 * Rows whose `match` column holds `id` get the `to` pair (ADR 0016). `fromCategoryId` is the
 * moved Category's old main (null when it was a main) on a Level move; a merge leaves it out.
 */
export interface PairRewrite {
  readonly match: { readonly column: 'category' | 'subcategory'; readonly id: CategoryId };
  readonly to: { readonly categoryId: CategoryId; readonly subcategoryId: CategoryId | null };
  readonly fromCategoryId?: CategoryId | null;
}

export interface LevelMovePlan {
  readonly category: Category;
  readonly rewrite: PairRewrite;
  readonly kindChange: CategoryKind | null;
}

/** Plans moving a Category to a new parent, or making it a main Category. */
export function planLevelMove(
  move: LevelMove,
  categories: readonly Category[],
): Result<LevelMovePlan, LevelMoveRefusal> {
  const category = categories.find((c) => c.id === move.categoryId);
  if (!category) return err('not-found');
  if (category.parentId === move.parentId) return err('no-change');
  if (move.parentId === category.id) return err('self-parent');
  const parent =
    move.parentId === null ? null : (categories.find((c) => c.id === move.parentId) ?? undefined);
  if (parent === undefined) return err('parent-missing');
  if (parent !== null && parent.parentId !== null) return err('parent-not-main');
  if (parent !== null && subcategoriesOf(category.id, categories).length > 0) {
    return err('has-subcategories');
  }
  const draft = { id: category.id, name: category.name, parentId: move.parentId };
  if (findCategoryNameClash(draft, categories)) return err('name-taken');
  const kindChange = parent !== null && parent.kind !== category.kind ? parent.kind : null;
  const moved: Category = {
    ...category,
    parentId: move.parentId,
    kind: kindChange ?? category.kind,
  };
  const column = category.parentId === null ? 'category' : 'subcategory';
  const to =
    parent === null
      ? { categoryId: category.id, subcategoryId: null }
      : { categoryId: parent.id, subcategoryId: category.id };
  const rewrite: PairRewrite = {
    match: { column, id: category.id },
    to,
    fromCategoryId: category.parentId,
  };
  return ok({ category: moved, rewrite, kindChange });
}

/** The pair after the rewrite, or null when the pair is not the one it matches. */
export function rewritePair(pair: CategoryPair, rewrite: PairRewrite): CategoryPair | null {
  const held = rewrite.match.column === 'category' ? pair.categoryId : pair.subcategoryId;
  return held === rewrite.match.id ? { ...rewrite.to } : null;
}
