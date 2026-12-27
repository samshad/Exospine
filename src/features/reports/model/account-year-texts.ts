import { formatMonthName, type CivilDate } from '@/domain';

/** The Account Year report's words (docs/srs/03 §2.6.3; plan §5 and non-spec texts 2, 3 and 8). */
export const ANNUAL_CURVE_TEXT = 'Annual Balance Curve';
export const YEAR_LEDGER_TITLE_TEXT = 'Account Year Ledger';
export const YEAR_LEDGER_SUBTITLE_TEXT = 'View monthly closing balances & curve for the year.';
export const SELECT_ACCOUNT_TEXT = 'Select Account';
export const CURVE_TEXT = 'Balance curve';
export const TRAJECTORY_TEXT = '12-Month Balance Trajectory';
export const BALANCE_TEXT = 'Balance';
export const YEAR_LOW_TEXT = 'Year Low';
export const YEAR_HIGH_TEXT = 'Year High';
export const HIGHEST_TAG_TEXT = '▲ Highest';
export const LOWEST_TAG_TEXT = '▼ Lowest';
export const NO_ACTIVITY_TEXT = 'no activity recorded';
export const CLOSING_COLUMN_TEXT = 'Closing balance';
export const CHANGE_COLUMN_TEXT = 'Change';
export const NO_ACCOUNTS_TITLE_TEXT = 'No accounts available';
export const NO_ACCOUNTS_HINT_TEXT =
  'Create an account to inspect its monthly closing balances and trajectory.';
export const YEAR_ERROR_TEXT = 'The annual ledger could not be loaded.';
export const FUTURE_YEAR_HINT_TEXT =
  'Select the current or a prior year to inspect closing balances.';

export const CHART_OPTIONS = [
  { value: 'curve', label: CURVE_TEXT },
  { value: 'trajectory', label: TRAJECTORY_TEXT },
] as const;

/** "No months elapsed in 2031". */
export const futureYearTitle = (year: number): string => `No months elapsed in ${String(year)}`;

/** "2026 Monthly Balance Curve — Cash · End of March": the chart card's subtitle. */
export function curveSubtitle(year: number, accountName: string, last: CivilDate): string {
  return `${String(year)} Monthly Balance Curve — ${accountName} · End of ${formatMonthName(last)}`;
}

/** "Opened 2026 at $1,000.00". */
export const openedText = (year: number, amount: string): string =>
  `Opened ${String(year)} at ${amount}`;

/** "YTD change +$200.00". */
export const ytdText = (amount: string): string => `YTD change ${amount}`;

/** "Entries dated after December are in the account balance, but not here." (`last`: the last month shown). */
export const laterEntriesText = (last: CivilDate): string =>
  `Entries dated after ${formatMonthName(last)} are in the account balance, but not here.`;

/** "first activity in March". */
export const firstActivityText = (month: CivilDate): string =>
  `first activity in ${formatMonthName(month)}`;

/** "March, May": the months a high or low fell in. */
export const monthList = (months: readonly CivilDate[]): string =>
  months.map(formatMonthName).join(', ');

/** "▲ High: March, May ($1,000.00)". */
export const highLine = (months: readonly CivilDate[], amount: string): string =>
  `▲ High: ${monthList(months)} (${amount})`;

/** "▼ Low: January ($400.00)". */
export const lowLine = (months: readonly CivilDate[], amount: string): string =>
  `▼ Low: ${monthList(months)} (${amount})`;
