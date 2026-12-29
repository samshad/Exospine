import { ACCOUNT_TEXT, BOOK_TEXT } from '@/shared/lib/common-texts';

/** Shown under the header when Back or Reload opens the saved version, as its stored row changed (D46). */
export const STALE_SAVED_REPORT_TEXT =
  'This saved report changed since you last opened it, so it shows the saved version.';

export const VIEW_TEXT = 'View';
export const LIST_VIEW_TEXT = 'List';
export const BREAKDOWN_VIEW_TEXT = 'Breakdown';
export const LIST_HELP_TEXT = 'Every matching entry, newest day first.';
export const BREAKDOWN_HELP_TEXT = 'Totals grouped the way you choose.';

export const COMPARE_VIEW_TEXT = 'Compare';
export const COMPARE_HELP_TEXT = 'Two periods, or two Books, side by side.';
export const COMPARE_KIND_TEXT = 'Compare kind';
export const PERIODS_KIND_TEXT = 'Period vs period';
export const BOOKS_KIND_TEXT = 'Book vs Book';
export const SIDE_A_TEXT = 'A';
export const SIDE_B_TEXT = 'B';
export const SWAP_PERIODS_TEXT = 'Swap periods';
export const SWAP_BOOKS_TEXT = 'Swap books';
export const DIFFERENCE_TEXT = 'Difference';
export const PERIOD_IGNORED_TEXT =
  'The period filter is ignored; the two selected periods are compared.';
export const BOOK_IGNORED_TEXT = 'The book filter is ignored; the two selected books are compared.';
export const SAME_BOOKS_TEXT = 'Both sides show the same books.';
/** A side of Book vs Book whose Book was deleted; `restorable` while it is in Recently Deleted. */
export const deletedSideText = (side: string, restorable: boolean): string =>
  `The book on side ${side} was deleted, so side ${side} has no entries. ${
    restorable
      ? 'Restore it from Recently Deleted, or choose another book.'
      : 'Choose another book.'
  }`;

export const TREND_VIEW_TEXT = 'Trend';
export const TREND_HELP_TEXT = 'How the totals move over time.';
export const TREND_MODE_TEXT = 'Trend mode';
export const NET_ONLY_TEXT = 'Net only';
export const SHOW_BY_TEXT = 'Show by';
export const AUTO_TEXT = 'Auto';
export const WEEK_TEXT = 'Week';

export const GROUP_BY_TEXT = 'Group by';
export const THEN_BY_TEXT = 'Then by';
export { SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';
export const ACCOUNT_KEY_TEXT = ACCOUNT_TEXT;
export const BOOK_KEY_TEXT = BOOK_TEXT;
export const QUARTER_TEXT = 'Quarter';
export const TAX_RATE_TEXT = 'Tax rate';
