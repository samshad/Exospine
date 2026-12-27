/** What the filings say on the Tax Report: the tiles, the chosen period and the hidden line. */
import {
  type Book,
  type BookId,
  filingPeriodName,
  type Period,
  periodStatusText,
  type TaxBookPick,
  type TaxFiling,
  taxedUpTo,
  taxPeriodStatus,
  type TaxPeriodStatus,
  type TaxTotalsGroup,
} from '@/domain';

import { isChosenPeriod } from './tax-report-data';

interface Filed {
  readonly pick: TaxBookPick;
  readonly books: readonly Book[];
  readonly filings: readonly TaxFiling[];
}

const periodStatusOf = (on: Filed, period: Period, taxedBooks: readonly BookId[]) =>
  taxPeriodStatus({ ...on, period, taxedBooks });

/**
 * The chosen period with the days of its last month, and a tile, which ends a month, by the groups
 * of all time; the tile that is the chosen period shows the chosen answer.
 */
export function periodStatusesOf(
  on: Filed,
  chosen: { readonly period: Period; readonly endDays: readonly TaxTotalsGroup[] },
  taxed: readonly TaxTotalsGroup[],
) {
  const { to: chosenTo } = chosen.period;
  const answer = periodStatusOf(
    on,
    chosen.period,
    chosenTo === null ? [] : taxedUpTo(taxed, chosenTo, chosen.endDays),
  );
  return {
    chosen: answer,
    tile: (period: Period): TaxPeriodStatus => {
      if (isChosenPeriod(period, chosen.period)) return answer;
      return periodStatusOf(on, period, period.to === null ? [] : taxedUpTo(taxed, period.to));
    },
  };
}

/** The hidden line: the period and its status; empty while the status is not known. */
export function statusLineOf(period: Period, status: TaxPeriodStatus | null): string {
  if (status === null || period.from === null) return '';
  const name = filingPeriodName({ periodStart: period.from, periodEnd: period.to });
  return [name, periodStatusText(status)].filter((text) => text !== null).join(', ');
}
