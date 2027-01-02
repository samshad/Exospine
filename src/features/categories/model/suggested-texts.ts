import { type CategoryKind, countedLabel } from '@/domain';

export const SUGGESTED_TEXT = 'Suggested categories';
export const SUGGESTED_HINT = 'Pick what you want to add. Nothing is added until you press Add.';
export const ARCHIVED_REASON = 'You have this one in Archived.';
export const ALL_ADDED_TEXT = 'You already have every suggested category.';
export const NOTHING_ADDED_TEXT = 'Nothing was added, because your categories have changed.';
export const ADD_FAILED_TEXT = "Couldn't add the categories. Nothing was changed.";

export const inYourCategoryText = (name: string) => `In your category ${name}`;

export const subcategoriesOfText = (name: string) => `Subcategories of ${name}`;

/** Why a name that the other Kind uses is not offered. */
export const nameTakenReason = (otherKind: CategoryKind) =>
  otherKind === 'income'
    ? 'You have an income category with this name.'
    : 'You have an expense category with this name.';

const CATEGORIES = { singular: 'category', plural: 'categories' };
const SUBCATEGORIES = { singular: 'subcategory', plural: 'subcategories' };

/** '3 categories and 14 subcategories'; a count of 0 is left out, and none at all gives ''. */
const counted = (categories: number, subcategories: number) =>
  [
    categories > 0 ? countedLabel(categories, CATEGORIES) : '',
    subcategories > 0 ? countedLabel(subcategories, SUBCATEGORIES) : '',
  ]
    .filter((part) => part !== '')
    .join(' and ');

export function addText(categories: number, subcategories: number): string {
  const what = counted(categories, subcategories);
  return what === '' ? 'Add' : `Add ${what}`;
}

export function addedText(categories: number, subcategories: number): string {
  const what = counted(categories, subcategories);
  return what === '' ? NOTHING_ADDED_TEXT : `Added ${what}`;
}
