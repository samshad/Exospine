import { NET_TAX_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT } from '@/shared/lib/common-texts';
import {
  type CurrencyCode,
  type DeletedGroupLine,
  EXPENSE_TEXT,
  formatCount,
  NET_TEXT,
  type NumberMarks,
  type ReportPeriod,
  reportPeriodLabel,
  savedPeriodKind,
  type TaxSide,
} from '@/domain';

import { CUSTOM_REPORT_PATH } from './report-texts';

/** The Custom Report's words (docs/srs/03 §2.6.6; stories 1 and 4 of spec #30). */
export const CUSTOM_REPORT_TEXT = 'Custom Report';
export const BACK_TEXT = 'Back';
export const CSV_TEXT = 'CSV';
export const FILTERS_TEXT = 'Filters';

/** Saving a report under a name (stories 4, 88 to 93, 146; non-spec 30, 31, 33, 35). */
export const SAVE_REPORT_TEXT = 'Save Report';
export const SAVE_DIALOG_TITLE = 'Save report';
export const REPORT_NAME_LABEL = 'Report name';
export const REPORT_NAME_PLACEHOLDER = 'e.g. Q4 Clinic Expenses';
export const SAVED_REPORT_GONE_TEXT = 'This saved report no longer exists.';

/** A Saved Report's address. */
export const savedReportPath = (id: string): string => `${CUSTOM_REPORT_PATH}/${id}`;
export const savedReportToastText = (name: string): string => `Saved report "${name}".`;
export const clashText = (name: string): string =>
  `A saved report called "${name}" already exists.`;

/** The "Saved Custom Reports" page (stories 100, D34). */
export const SAVED_LIST_TITLE_TEXT = 'Saved Custom Reports';
export const SAVED_LIST_HINT_TEXT = 'Open any saved report.';
export const SAVED_LIST_EMPTY_TEXT = 'No saved reports yet.';

/** A Saved Report's header (stories 104 to 111; non-spec 26 to 29, 35, 39). */
export const EDITED_TEXT = 'Edited';
export const SAVE_AS_NEW_TEXT = 'Save as new…';
export const REVERT_TEXT = 'Revert';
export const RENAME_TEXT = 'Rename';
export const DELETE_TEXT = 'Delete';
export const MORE_TEXT = 'More';
export const RENAME_DIALOG_TITLE = 'Rename report';
export const TAX_OFF_NOTE_TEXT = 'This report has tax settings that are not used while Tax is off.';
export const TURN_ON_TAX_TEXT = 'Turn on Tax';
export const TAX_TURNED_ON_TEXT = 'Tax turned on.';
export const updatedText = (name: string): string => `Updated "${name}".`;

/** The Save dialog's line: which kind of period is saved (ADR 0043). */
export function periodLineText(period: ReportPeriod): string {
  const label = reportPeriodLabel(period);
  return savedPeriodKind(period) === 'rolling'
    ? `Period: ${label}. Moves with the calendar.`
    : `Period: ${label}. Stays fixed.`;
}

/** The Report Filters panel (stories 6 to 12, non-spec texts 1 to 5, 14). */
export const REPORT_FILTERS_TEXT = 'Report Filters';
export const SUBTITLE_ALL_TEXT = 'Filter entries by period, book, tax, accounts, or amount.';
export const SUBTITLE_NO_TAX_TEXT = 'Filter entries by period, book, accounts, or amount.';
export const SUBTITLE_NO_BOOK_TEXT = 'Filter entries by period, tax, accounts, or amount.';
export const SUBTITLE_PLAIN_TEXT = 'Filter entries by period, accounts, or amount.';
export const TIMELINE_TEXT = 'Timeline';
export const ACCOUNTS_AND_BOOKS_TEXT = 'Accounts and Books';
export const WHAT_TEXT = 'What';
export const SEARCH_AND_AMOUNT_TEXT = 'Search and amount';
export const CLEAR_ALL_TEXT = 'Clear all';

/** The Book, Type, Tax and search fields (stories 29, 36, 39, 44, 45). */
export { BOOKS_TEXT } from '@/shared/lib/common-texts';
export const ALL_BOOKS_TEXT = 'All books';
export const TYPE_TEXT = 'Type';
export const TAX_ANY_TEXT = 'Any';
export const TAX_WITH_TEXT = 'With tax';
export const TAX_WITHOUT_TEXT = 'Without tax';
export const TAX_RATE_CHOICE_TEXT = 'Specific rate';
export const RATE_FIELD_TEXT = 'Rate (%)';
export const RATE_HINT_TEXT = 'e.g. 13 or 14';
export const SEARCH_LABEL_TEXT = 'Name or note contains';
export const SEARCH_PLACEHOLDER_TEXT = 'Merchant or note keyword';
export const AMOUNT_TITLE_TEXT = 'Amount (ignoring sign)';

/** The reason under a greyed currency (story 42). */
export const noAccountUsesText = (code: CurrencyCode): string =>
  `None of the chosen accounts use ${code}`;

/** The criteria chips (stories 14, 121; non-spec 19). */
export const DELETED_ACCOUNT_TEXT = 'Deleted account';
export const DELETED_CATEGORY_TEXT = 'Deleted category';
export const overText = (amount: string): string => `Over ${amount}`;
export const underText = (amount: string): string => `Under ${amount}`;
/** The Specific rate chip; `rate` is already in the person's marks. */
export const taxRateChipText = (rate: string): string => `Tax rate: ${rate}%`;
export const amountRangeText = (min: string, max: string): string => `${min} to ${max}`;

/** The tiles (story 54). */
export const EXPENSE_TILE_TEXT = EXPENSE_TEXT;
export const NET_TILE_TEXT = NET_TEXT;
export { NET_TAX_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT };

/** The words for the side of an Entry's tax (story 150). */
export const taxSideText = (side: TaxSide): string =>
  side === 'collected' ? TAX_COLLECTED_TEXT : TAX_PAID_TEXT;

/** The results states (stories 57, 58) and the empty state's lines (stories 43, 124, 125). */
export const NO_ENTRIES_MATCH_TEXT = 'No entries match.';
export const REPORT_ERROR_TEXT = 'The report could not be loaded.';
/** Spec-1 (lead approved): a remembered Business pick with no Business Book. */
export const NO_BUSINESS_BOOKS_TEXT = 'No Business Books are left. Clear all to start again.';

/** "None of the chosen accounts use USD." */
export const noAccountUsesLineText = (code: CurrencyCode): string => `${noAccountUsesText(code)}.`;

/** The line under "No entries match." for a group whose chosen items were all deleted (stories 124, 125). */
export function deletedLineText(line: DeletedGroupLine): string {
  const noun = line.group;
  const one = line.count === 'one';
  const opening = one ? `The chosen ${noun} was deleted.` : `Every chosen ${noun} was deleted.`;
  if (line.restorable) {
    return one
      ? `${opening} Restore it from Recently Deleted, or remove its chip.`
      : `${opening} Restore them from Recently Deleted, or remove their chips.`;
  }
  return one
    ? `${opening} Remove its chip to see entries.`
    : `${opening} Remove their chips to see entries.`;
}

/** The phone sheet's bottom button (stories 10, 11; D15). `count` null is "still loading". */
export function showEntriesText(count: number | null, marks: NumberMarks): string {
  if (count === null) return 'Show results';
  if (count === 0) return 'No entries match';
  return count === 1 ? 'Show 1 entry' : `Show ${formatCount(count, marks)} entries`;
}
