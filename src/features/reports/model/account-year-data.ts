import {
  type Account,
  type AccountId,
  type AccountYearMonth,
  type AccountYearStats,
  type CivilDate,
  civilDateParts,
  formatMonthName,
  formatMonthYear,
  formatShortMonth,
  isTooLarge,
  parseAccountId,
  type TotalAmount,
} from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';

import {
  BALANCE_TEXT,
  curveSubtitle,
  firstActivityText,
  HIGHEST_TAG_TEXT,
  highLine,
  LOWEST_TAG_TEXT,
  lowLine,
  monthList,
  NO_ACTIVITY_TEXT,
  openedText,
  ytdText,
} from './account-year-texts';

/** The chart the card shows: month-end balances as a line, or each month's change as bars (D2). */
export type AccountYearChartKind = 'curve' | 'trajectory';

/** What Account Year keeps for this tab's session under its history key (ADR 0018). */
export interface AccountYearSession {
  readonly chart: AccountYearChartKind;
}

export const EMPTY_ACCOUNT_YEAR_SESSION: AccountYearSession = { chart: 'curve' };

export function isAccountYearSession(value: unknown): value is AccountYearSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'chart' in value &&
    (value.chart === 'curve' || value.chart === 'trajectory')
  );
}

export const isEmptyAccountYearSession = (session: AccountYearSession): boolean =>
  session.chart === EMPTY_ACCOUNT_YEAR_SESSION.chart;

/** The shown year: `?year=` as a whole number 0 to 9999, else this year (a negative, fractional or huge value never reaches a rule). */
export function parseYearParam(raw: string | null, today: CivilDate): number {
  return raw !== null && /^\d{1,4}$/.test(raw) ? Number(raw) : civilDateParts(today).year;
}

/** Which Account the screen shows and whether the address names one that is not there. */
export interface ChosenAccount {
  readonly id: AccountId | null;
  /** A route id that parses to no Account (a wrong or deleted address): the error state. */
  readonly missing: boolean;
}

/**
 * The Account of the screen: the route's id, else a known `?account=`, else the preselected one (the
 * Primary rule), else, with no open Account, the first closed one. A stale `?account=`
 * falls back; a route id that names no Account is `missing`.
 */
export function chosenAccount(input: {
  routeId: string | undefined;
  queryId: string | null;
  accounts: readonly Account[] | undefined;
  preselected: AccountId | null;
}): ChosenAccount {
  const { routeId, queryId, accounts, preselected } = input;
  const known = (raw: string | null): AccountId | null => {
    const parsed = raw === null ? null : parseAccountId(raw);
    return parsed?.ok === true && accounts?.some((a) => a.id === parsed.value) === true
      ? parsed.value
      : null;
  };
  if (routeId !== undefined) {
    const id = known(routeId);
    return { id, missing: id === null && accounts !== undefined };
  }
  return { id: known(queryId) ?? preselected ?? accounts?.[0]?.id ?? null, missing: false };
}

/** A highlighted point's line above the chart; structurally a `ChartReadoutValue`. */
export interface ChartReadoutText {
  readonly title: string;
  readonly lines: readonly { label: string; value: string }[];
}

export interface ChartFormat {
  readonly amountText: (amount: TotalAmount, signed?: boolean) => string;
  readonly shortText: (minor: number) => string;
}

const asPoint = (amount: TotalAmount): number | null => (isTooLarge(amount) ? null : amount);

/** The chart as numbers and text: one point per month shown. */
export function yearChart(
  months: readonly AccountYearMonth[],
  chart: AccountYearChartKind,
  format: ChartFormat,
) {
  const values = months.map((m) => asPoint(chart === 'curve' ? m.closing : m.change));
  return {
    axis: {
      labels: months.map((m) => formatShortMonth(m.month)),
      ticks: format.shortText,
      names: months.map(
        (m) => `${formatMonthYear(m.month)}, ${BALANCE_TEXT} ${format.amountText(m.closing)}`,
      ),
    },
    points: values,
    /** The highlighted month, else the latest shown month (D3). */
    readout(index: number | null): ChartReadoutText | null {
      const month = months[index ?? months.length - 1];
      if (month === undefined) return null;
      return {
        title: formatMonthYear(month.month),
        lines: [{ label: BALANCE_TEXT, value: format.amountText(month.closing) }],
      };
    },
  };
}

const tagText = (tag: AccountYearMonth['tag']): string | null =>
  tag === 'highest' ? HIGHEST_TAG_TEXT : tag === 'lowest' ? LOWEST_TAG_TEXT : null;

const noteText = (month: AccountYearMonth): string | null =>
  month.note === 'no-activity'
    ? NO_ACTIVITY_TEXT
    : month.note === 'first-activity'
      ? firstActivityText(month.month)
      : null;

/** One table row: the month's name, its ledger link, tag and note, and the two amounts. */
export interface YearRow {
  readonly key: string;
  readonly name: string;
  readonly href: string;
  readonly tag: string | null;
  readonly note: string | null;
  readonly closing: TotalAmount;
  readonly change: TotalAmount;
}

export const yearRows = (
  months: readonly AccountYearMonth[],
  hrefOf: (month: CivilDate) => string,
): YearRow[] =>
  months.map((m) => ({
    key: m.month,
    name: formatMonthName(m.month),
    href: hrefOf(m.month),
    tag: tagText(m.tag),
    note: noteText(m),
    closing: m.closing,
    change: m.change,
  }));

/** The four stats and the two lines under the chart, as text. */
export interface YearStatsText {
  readonly opened: string;
  readonly ytd: string;
  /** Null when every month closes the same: no Year Low or Year High stat. */
  readonly low: { readonly month: string; readonly amount: string } | null;
  readonly high: { readonly month: string; readonly amount: string } | null;
  readonly highLine: string | null;
  readonly lowLine: string | null;
  readonly subtitle: string;
}

export function yearStatsText(
  stats: AccountYearStats,
  year: number,
  accountName: string,
  last: CivilDate,
  format: ChartFormat,
): YearStatsText {
  const part = (m: AccountYearStats['high']) =>
    m === null ? null : { month: monthList(m.months), amount: format.amountText(m.amount) };
  const high = part(stats.high);
  const low = part(stats.low);
  return {
    opened: openedText(year, format.amountText(stats.opened)),
    ytd: ytdText(format.amountText(stats.ytdChange, true)),
    low,
    high,
    highLine:
      stats.high === null || high === null || stats.high.months.length === 0
        ? null
        : highLine(stats.high.months, high.amount),
    lowLine:
      stats.low === null || low === null || stats.low.months.length === 0
        ? null
        : lowLine(stats.low.months, low.amount),
    subtitle: curveSubtitle(year, accountName, last),
  };
}

/** True when any shown closing or change is too large (one notice). */
export const yearTooLarge = (months: readonly AccountYearMonth[]): boolean =>
  months.some((m) => isTooLarge(m.closing) || isTooLarge(m.change));

export type YearChart = ReturnType<typeof yearChart>;

/** What the Account Year screen shows: the Account, the year and its range, the months and their texts. */
export interface AccountYearData extends LoadState {
  /** The Accounts offered in the picker (open and closed). */
  readonly accounts: readonly Account[];
  readonly account: Account | null;
  readonly year: number;
  readonly range: { readonly from: number; readonly to: number };
  /** No Account exists at all: the empty state. */
  readonly noAccounts: boolean;
  /** A year that has not begun: no months. */
  readonly future: boolean;
  readonly tooLarge: boolean;
  readonly rows: readonly YearRow[];
  readonly stats: YearStatsText | null;
  /** Says that later Posted Entries are in the balance only; null for any year but this one. */
  readonly laterNote: string | null;
  readonly chart: YearChart;
  readonly chartKind: AccountYearChartKind;
  readonly activeIndex: number | null;
  readonly onActive: (index: number | null) => void;
  readonly onChart: (chart: AccountYearChartKind) => void;
  readonly onAccount: (id: AccountId) => void;
  readonly onYear: (year: number) => void;
  readonly download: () => void;
}
