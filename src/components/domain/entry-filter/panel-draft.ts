import {
  bySortOrder,
  DEFAULT_MARKS,
  isAmountSyntax,
  type Category,
  type CategoryId,
  type EntryFilter,
  type NumberMarks,
  subcategoriesOf,
} from '@/domain';
import { ARCHIVED_BADGE_TEXT } from '@/shared/lib/common-texts';

import type { ChoiceOption } from './ChoiceList';

/** The fields the Categories section reads and writes; an Entry Filter and a Report Filter both hold them. */
export type CategoryFields = Pick<
  EntryFilter,
  'categoryIds' | 'subcategoryIds' | 'notTheseCategories' | 'noSubcategory'
>;

/**
 * Sets the picked Categories. Subcategory choices only exist for exactly one
 * Category, so any other count clears them (D8).
 */
export function withCategories<D extends CategoryFields>(
  draft: D,
  categoryIds: readonly CategoryId[],
): D {
  if (categoryIds.length === 1) return { ...draft, categoryIds };
  return { ...draft, categoryIds, subcategoryIds: [], noSubcategory: false };
}

/** Keeps only digits and the decimal and thousands marks while typing in Minimum / Maximum. */
export function typedAmount(text: string, marks: NumberMarks = DEFAULT_MARKS): string {
  const allowed = `0123456789${marks.decimal}${marks.thousands} `;
  return Array.from(text)
    .filter((c) => allowed.includes(c))
    .join('');
}

/** Under an Amount field that cannot be read (D25), with the person's decimal mark. */
export const amountProblemText = (marks: NumberMarks): string =>
  `Enter an amount like 12${marks.decimal}50.`;

/** True for blank text or an amount some currency can read, such as "1,200.50". */
export function isAmountText(text: string, marks: NumberMarks = DEFAULT_MARKS): boolean {
  return text.trim() === '' || isAmountSyntax(text, marks);
}

/** An archived Category or Budget shows in the panel only while it is picked. */
export function shownWhilePicked<Id>(
  item: { readonly id: Id; readonly isArchived: boolean },
  picked: readonly Id[],
): boolean {
  return !item.isArchived || picked.includes(item.id);
}

/** Main Categories to pick from; an archived one shows only while it is picked, or always with `archived`. */
export function mainCategories(
  categories: readonly Category[],
  picked: readonly CategoryId[],
  archived = false,
) {
  return categories
    .filter((c) => c.parentId === null && (archived || shownWhilePicked(c, picked)))
    .toSorted(bySortOrder);
}

/** The Subcategories of one Category; an archived one shows only while it is picked, or always with `archived`. */
export function subcategoryOptionsOf(
  categories: readonly Category[],
  parent: CategoryId,
  picked: readonly CategoryId[],
  archived = false,
) {
  return subcategoriesOf(parent, categories)
    .filter((c) => archived || shownWhilePicked(c, picked))
    .toSorted(bySortOrder);
}

/** Choices for a list of Categories: with `archivedGroup`, the archived ones go last under "Archived". */
export function categoryOptions(
  items: readonly Category[],
  archivedGroup: boolean,
): ChoiceOption<CategoryId>[] {
  const option = (c: Category): ChoiceOption<CategoryId> => ({ value: c.id, label: c.name });
  if (!archivedGroup) return items.map(option);
  return [
    ...items.filter((c) => !c.isArchived).map(option),
    ...items.filter((c) => c.isArchived).map((c) => ({ ...option(c), group: ARCHIVED_BADGE_TEXT })),
  ];
}

/**
 * The main Categories to show for a search: those it found, themselves or through a Subcategory, and
 * every picked one, in the order of the list. `found` counts only those the search found.
 */
export function searchedMains(
  mains: readonly Category[],
  matches: readonly { readonly category: Category }[],
  picked: readonly CategoryId[],
): { readonly shown: Category[]; readonly found: number } {
  const hits = new Set(matches.map(({ category }) => category.parentId ?? category.id));
  return {
    shown: mains.filter((c) => hits.has(c.id) || picked.includes(c.id)),
    found: mains.filter((c) => hits.has(c.id)).length,
  };
}
