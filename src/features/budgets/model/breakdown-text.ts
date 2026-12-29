import { type CategoryKind, countedLabel, ENTRIES_USAGE_LABEL } from '@/domain';
import { CATEGORY_BREAKDOWN_TEXT, CATEGORY_TEXT } from '@/shared/lib/common-texts';

/** The Category breakdown card texts (plan M3.2c §6, stories 97, 98), built once here. */
export const BREAKDOWN_TITLE = CATEGORY_BREAKDOWN_TEXT;
export const SHOW_SUBCATEGORIES_TEXT = 'Show subcategories';
export const GROUP_BY_CATEGORY_TEXT = 'Group by category';
export const HIDE_EMPTY_TEXT = 'Hide empty categories';
export const NO_ENTRIES_TEXT = 'No entries';

/** "Show 3 empty categories with limits". */
export const showEmptyText = (count: number): string =>
  `Show ${countedLabel(count, { singular: 'empty category', plural: 'empty categories' })} with limits`;

/** The chip that clears the filter: "Clear filter · Groceries" (03:645). */
export const clearFilterText = (name: string): string => `Clear filter \u00b7 ${name}`;

/** "1 entry", "5 entries", "No entries". */
export const entriesText = (count: number): string =>
  count === 0 ? NO_ENTRIES_TEXT : countedLabel(count, ENTRIES_USAGE_LABEL);

/** "34% of spent" / "34% of earned" (03:651). */
export const shareOfText = (share: string, side: CategoryKind): string =>
  `${share} of ${side === 'expense' ? 'spent' : 'earned'}`;

export const limitText = (amount: string): string => `Limit ${amount}`;

/** The table's column headers (plan §10 item 3); the second is Spent or Earned. */
export function breakdownColumns(amountColumn: string): string[] {
  return [CATEGORY_TEXT, amountColumn, 'Entries', 'Share', 'Limit'];
}
