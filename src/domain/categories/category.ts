import type { CategoryKind } from '../entries/entry-facts';
import { hasIdShape } from '../id-shape';
import { err, ok, type Result } from '../result';

export type CategoryId = string & { readonly __brand: 'CategoryId' };

/** Letters, digits, `-` and `_`, 1 to 64 characters; the only way to make a CategoryId from text. */
export function parseCategoryId(text: string): Result<CategoryId, 'invalid-id'> {
  return hasIdShape(text) ? ok(text as CategoryId) : err('invalid-id');
}

export const CATEGORY_ICON_MAX = 64;
export const CATEGORY_EMOJI_MAX = 64;

/** A main Category, or a Subcategory when `parentId` is set (02 §2.3). */
export interface Category {
  readonly id: CategoryId;
  readonly name: string;
  readonly kind: CategoryKind;
  readonly parentId: CategoryId | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly emoji: string | null;
  readonly sortOrder: number;
  readonly isArchived: boolean;
}

/** A Subcategory has a main Category; a main Category has none. */
export const isSubcategory = (category: Pick<Category, 'parentId'>): boolean =>
  category.parentId !== null;

/** The Subcategories under one main Category (archived ones too), in the order given. */
export const subcategoriesOf = (id: CategoryId, categories: readonly Category[]): Category[] =>
  categories.filter((c) => c.parentId === id);

export type CategoryProblem =
  | 'name-required'
  | 'icon-too-long'
  | 'emoji-too-long'
  | 'self-parent'
  | 'parent-missing'
  | 'parent-not-main'
  | 'kind-differs-from-parent'
  | 'has-subcategories';

/** 02 §4.5.1. `all` is every stored Category (the edited one may be among them). */
export function validateCategory(
  category: Category,
  all: readonly Category[],
): Result<Category, CategoryProblem> {
  if (category.name.trim() === '') return err('name-required');
  if (category.icon !== null && category.icon.length > CATEGORY_ICON_MAX) {
    return err('icon-too-long');
  }
  if (category.emoji !== null && category.emoji.length > CATEGORY_EMOJI_MAX) {
    return err('emoji-too-long');
  }
  if (category.parentId === null) return ok(category);
  if (category.parentId === category.id) return err('self-parent');
  const parent = all.find((c) => c.id === category.parentId);
  if (!parent) return err('parent-missing');
  if (parent.parentId !== null) return err('parent-not-main');
  if (parent.kind !== category.kind) return err('kind-differs-from-parent');
  if (subcategoriesOf(category.id, all).some((c) => c.id !== category.id)) {
    return err('has-subcategories');
  }
  return ok(category);
}

/** The Categories to offer: archived ones stay hidden unless one is the chosen `value`. */
export function selectableCategories(
  categories: readonly Category[],
  value: CategoryId | null,
): Category[] {
  return categories.filter((category) => !category.isArchived || category.id === value);
}
