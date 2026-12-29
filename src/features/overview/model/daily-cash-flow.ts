import {
  civilDateParts,
  type CivilDate,
  countedGroups,
  daysInRange,
  type CurrencyCode,
  type CurrencyTotals,
  type DateRange,
  type DayTotalsGroup,
  filteredTotals,
  formatLongDate,
  barOf,
  mainCurrencyFirst,
  type TotalAmount,
  INCOME_TEXT,
} from '@/domain';
import { DAY_COLUMN_TEXT, SPENDING_TEXT } from '@/shared/lib/common-texts';

import { cashFlowTitle } from './cash-flow';

/** Chart height in CSS pixels. */
export const DAILY_CHART_HEIGHT = 160;

/** How one currency's amounts read, built from the Formatting settings: a total, and a short y tick. */
export interface CurrencyText {
  readonly amount: (value: TotalAmount) => string;
  readonly tick: (value: number) => string;
}

/** One currency's daily chart and its table, one column per day of the month. */
export interface DailyChart {
  readonly currency: CurrencyCode;
  /** "December cash flow (CAD)": the chart's name and its table's caption. */
  readonly title: string;
  readonly labels: readonly string[];
  readonly names: readonly string[];
  readonly income: readonly (number | null)[];
  readonly spending: readonly (number | null)[];
  readonly ticks: (value: number) => string;
  readonly table: {
    readonly columns: readonly string[];
    readonly rows: readonly { readonly key: string; readonly cells: readonly string[] }[];
  };
}

/** What the Daily view draws: the charts once the day totals are in, and each chart's highlighted day. */
export interface DailyCharts {
  /** One chart per currency; undefined until the day totals and the Main Currency are in. */
  readonly charts: readonly DailyChart[] | undefined;
  /** The highlighted day of a currency's chart; null for none. */
  readonly activeOf: (currency: CurrencyCode) => number | null;
  readonly setActive: (currency: CurrencyCode, index: number | null) => void;
}

/**
 * One chart per currency with activity, Main Currency first. Each day is folded by the one counting
 * rule (`countedGroups`, then `filteredTotals`): Refunds net off, Transfers and Balance Corrections
 * are left out, so the daily sums agree with the rows view.
 */
export function dailyCashFlow(
  groups: readonly DayTotalsGroup[],
  month: DateRange,
  mainCurrency: CurrencyCode | null | undefined,
  textOf: (currency: CurrencyCode) => CurrencyText,
): DailyChart[] {
  const counted = countedGroups(groups);
  const perDay = new Map<CivilDate, DayTotalsGroup[]>();
  for (const group of counted) perDay.set(group.day, [...(perDay.get(group.day) ?? []), group]);
  const totalsOf = new Map<CivilDate, Map<CurrencyCode, CurrencyTotals>>();
  for (const [day, rows] of perDay)
    totalsOf.set(day, new Map(filteredTotals(rows).map((row) => [row.currency, row])));
  const days = daysInRange(month.from, month.to);
  const currencies = mainCurrencyFirst(filteredTotals(counted), mainCurrency);
  return currencies.map(({ currency }) => {
    const { amount: text, tick } = textOf(currency);
    const figures = days.map((day) => {
      const found = totalsOf.get(day)?.get(currency);
      return { day, income: found?.income ?? 0, spending: found?.expense ?? 0 };
    });
    const title = `${cashFlowTitle(month)} (${currency})`;
    return {
      currency,
      title,
      labels: days.map((day) => String(civilDateParts(day).day)),
      names: figures.map(
        ({ day, income, spending }) =>
          `${formatLongDate(day)}: ${INCOME_TEXT} ${text(income)}, ${SPENDING_TEXT} ${text(spending)}`,
      ),
      income: figures.map(({ income }) => barOf(income)),
      spending: figures.map(({ spending }) => barOf(spending)),
      ticks: tick,
      table: {
        columns: [DAY_COLUMN_TEXT, INCOME_TEXT, SPENDING_TEXT],
        rows: figures.map(({ day, income, spending }) => ({
          key: day,
          cells: [String(civilDateParts(day).day), text(income), text(spending)],
        })),
      },
    };
  });
}
