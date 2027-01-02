import { CATEGORIES_TEXT } from '@/shared/lib/common-texts';

/** The Summary screen's words (docs/srs/03 §2.6.7; plan §5 and owner decision D8). */
export const SUMMARY_SUBTITLE_TEXT = 'Every currency on its own, never added together.';
export const ALL_ACCOUNTS_TEXT = 'All accounts';
export const CLOSED_TAG_TEXT = 'Closed';
export const showAllCategoriesText = (count: number): string =>
  `Show all ${String(count)} categories`;
export const INCOME_EXPENSES_MODE_TEXT = 'Income & expenses';
export const NET_TOTAL_TEXT = 'Net total';
export const TOTAL_SPENDING_TEXT = 'Total spending';
export const SUMMARY_EMPTY_TITLE_TEXT = 'Nothing to summarise';
export const SUMMARY_EMPTY_TEXT = 'No income or expenses for these Accounts in this period.';
export const SUMMARY_ERROR_TITLE_TEXT = 'Summary unavailable';
export const SUMMARY_ERROR_TEXT = 'The summary could not be loaded.';
export const WAITING_NOTE_TEXT =
  "Overdue covers only this period's dates. Every unpaid bill is on the Scheduled page.";
/** The `aria-label` of the chip rows and of the mode switch. */
export const CATEGORIES_GROUP_TEXT = CATEGORIES_TEXT;
export const SUMMARY_MODE_TEXT = 'Summary mode';

/** The word before the money in and out of a waiting row: "Overdue · in $1.00 · out $2.00". */
export const IN_WORD = 'in';
export const OUT_WORD = 'out';
