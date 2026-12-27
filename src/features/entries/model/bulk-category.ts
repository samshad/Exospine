import {
  type Category,
  type CategoryId,
  type BulkWriteSkip,
  type CategoryKind,
  kindOfDirection,
  selectableCategories,
  subcategoryChoices,
  withSkipLines,
} from '@/domain';

/** "Change category · [N] of [M]": N = eligible rows, M = selected rows, a Transfer once (D15). */
export function bulkCategoryTitle(eligible: number, selected: number): string {
  return `Change category · ${String(eligible)} of ${String(selected)}`;
}

/** What the dialog and the toast know of the Category pick. */
export interface CategoryPick {
  categoryId: CategoryId;
  subcategoryId: CategoryId | null;
  kind: CategoryKind;
}

/** The dialog opens on the first eligible row's Kind (D5): its Category's, else its Direction's. */
export function firstKind(
  eligible: readonly { categoryId: CategoryId | null; direction: 'inflow' | 'outflow' }[],
  categories: readonly Category[],
): CategoryKind {
  const first = eligible[0];
  if (first === undefined) return 'expense';
  const own = categories.find((c) => c.id === first.categoryId)?.kind;
  return own ?? kindOfDirection(first.direction);
}

/**
 * The pick must still be a live choice at write time: the Category is a main, unarchived
 * Category of the picked Kind and the Subcategory (if any) is an unarchived child of it.
 */
export function isLivePick(categories: readonly Category[], pick: CategoryPick): boolean {
  const category = selectableCategories(categories, null).find((c) => c.id === pick.categoryId);
  if (category?.parentId !== null || category.kind !== pick.kind) return false;
  if (pick.subcategoryId === null) return true;
  return subcategoryChoices(categories, category.id, null).some((c) => c.id === pick.subcategoryId);
}

/** "Make refunds?" body (03 §2.3.1). */
export function refundsText(count: number, category: string): string {
  return count === 1
    ? `1 entry will become a refund of ${category}.`
    : `${String(count)} entries will become refunds of ${category}.`;
}

/** "3 changed to Groceries." then the skip sentences. */
export function categoryChangedText(
  count: number,
  category: string,
  skipped: readonly BulkWriteSkip[],
): string {
  return withSkipLines(`${String(count)} changed to ${category}.`, skipped);
}

/** The pick was archived or removed while the dialog was open (not in D16). */
export const CATEGORY_GONE_TEXT = 'That category is no longer available.';

/** The bulk Category write failed (as Delete's, not in D16). */
export const BULK_CATEGORY_FAILED_TEXT = 'Could not change the category.';
