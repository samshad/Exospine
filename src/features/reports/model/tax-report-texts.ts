/** The words of the whole Tax Report. */
import { countedLabel } from '@/domain';
import { UNIT_LABELS } from '@/shared/lib/repeat-texts';

import { NET_TILE_TEXT } from './custom-report-texts';

export const QUARTERS_TEXT = 'Quarters';
export const MONTHS_TEXT = UNIT_LABELS.monthly;
export const fullYearText = (year: number): string => `Full Year ${String(year)}`;
export const CUSTOM_RANGE_TEXT = 'Pick custom date range';
export const quarterNetText = (amount: string): string => `${NET_TILE_TEXT} ${amount}`;
export const noPaidEntriesText = (periodName: string): string => `No paid entries in ${periodName}`;
export const PICK_ANOTHER_PERIOD_TEXT = 'Pick another period, or clear some filters.';

/** The badge of the Filters panel's choices, and what takes them off (story 21). */
export const extraFiltersText = (count: number): string =>
  `${countedLabel(count, { singular: 'extra filter', plural: 'extra filters' })} on`;
export const CLEAR_EXTRA_FILTERS_TEXT = 'Clear extra filters';

/** A currency's note and tiles (stories 23 to 27). */
export const BUSINESS_ONLY_NOTE_TEXT = 'Business Books only · Tax is included in the total price';
export const TAX_INCLUDED_NOTE_TEXT = 'Tax is included in the total price';
export const ON_BUSINESS_INCOME_TEXT = 'On business income';
export const NO_TAX_COLLECTED_TEXT = 'No tax collected in this period';
export const ON_BUSINESS_PURCHASES_TEXT = 'On business purchases';
export const NO_TAX_PAID_TEXT = 'No tax paid in this period';
// No-break spaces, so a narrow tile never splits the formula.
export const COLLECTED_LESS_PAID_TEXT = 'Collected\u00a0−\u00a0paid';
export const HOME_TAX_PAID_TEXT = 'Home tax paid';
export const HOME_TAX_COLLECTED_TEXT = 'Home tax collected';
export const NOT_IN_RETURN_TEXT = 'Not part of business tax';
export const BY_TAX_TEXT = 'By tax';

/** The splits, By Book and the breakdowns (stories 36 to 43). */
export const TAXED_INCOME_TEXT = 'Taxed income (pre-tax)';
export const NON_TAXED_INCOME_TEXT = 'Non-taxed income';
export const TOTAL_INCOME_TEXT = 'Total income';
export const totalIncomeText = (amount: string): string => `${TOTAL_INCOME_TEXT}: ${amount}`;
export const NO_INCOME_TO_SPLIT_TEXT = 'No income to split in this period.';
export const BY_BOOK_TEXT = 'By Book';
export const BY_BOOK_NOTE_TEXT =
  'Only business Books count toward a filed period. Home tax is shown for reference only.';
export const ENTRIES_TEXT = 'Entries';
export const FIGURES_TEXT = 'Figures';
export const INCOME_BREAKDOWN_TEXT = 'Income breakdown';
export const EXPENSE_BREAKDOWN_TEXT = 'Expense breakdown';
export const TOTAL_EXPENSES_TEXT = 'Total expenses';
export { CATEGORY_BREAKDOWN_TEXT, EXPENSES_PRE_TAX_TEXT } from '@/shared/lib/common-texts';

/** The list of taxed Entries (stories 44 to 46). */
export const TAXED_ENTRIES_TEXT = 'Taxed entries';
export const PRE_TAX_TEXT = 'Pre-tax';
