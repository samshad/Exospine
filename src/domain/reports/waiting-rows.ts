import { addDays, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Period } from '../dates/period';
import type { EntryFilterType } from '../entries/entry-filter';

/** Only Standard Entries wait: no Transfers, loan rows or Corrections. */
export const WAITING_TYPES: readonly EntryFilterType[] = ['normal'];

/** A range of Due dates, both ends included; null is open. */
export interface WaitingRange {
  readonly from: CivilDate | null;
  readonly to: CivilDate | null;
}

/** The two ranges of money still waiting, as `waitingRanges` gives them; null is none. */
export interface WaitingRanges {
  readonly overdue: WaitingRange | null;
  readonly dueLater: WaitingRange | null;
}

function rangeOrNull(from: CivilDate | null, to: CivilDate | null): WaitingRange | null {
  return from !== null && to !== null && compareCivilDates(to, from) < 0 ? null : { from, to };
}

/**
 * The Due-date ranges of the two waiting rows: Overdue runs from the period's start to the day
 * before today, Due later from today (or the period's start, if later) to the period's end.
 */
export function waitingRanges(period: Period, today: CivilDate): WaitingRanges {
  const yesterday = addDays(today, -1);
  const overdueTo =
    period.to !== null && compareCivilDates(period.to, yesterday) < 0 ? period.to : yesterday;
  const dueLaterFrom =
    period.from !== null && compareCivilDates(period.from, today) > 0 ? period.from : today;
  return {
    overdue: rangeOrNull(period.from, overdueTo),
    dueLater: rangeOrNull(dueLaterFrom, period.to),
  };
}
