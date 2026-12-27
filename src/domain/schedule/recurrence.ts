import {
  civilDate,
  civilDateParts,
  compareCivilDates,
  daysBetween,
  shiftMonth,
  type CivilDate,
} from '../dates/civil-date';
import { dayStep, LAST_CIVIL_DATE, monthsBetween } from '../dates/date-steps';
import { periodOf } from '../dates/period';
import type { Entry } from '../entries/entry';

/** The most steps a Series counts from its anchor (about ten years of daily steps); 02 §4.10.4. */
export const SERIES_PERIOD_CAP = 3660;

/** The fields of an Entry that say how its Series repeats. */
export type SeriesRule = Pick<
  Entry,
  'dueOn' | 'repeatEvery' | 'repeatUnit' | 'repeatEndOn' | 'seriesOn' | 'seriesDay'
>;

/**
 * The date every next date, projection and catch-up counts from: the Series date, or the
 * Due date when the Series date is empty (02 §2.4, §4.10.4). Null when the rule has neither.
 */
export function seriesAnchor(rule: SeriesRule): CivilDate | null {
  return rule.seriesOn ?? rule.dueOn;
}

function monthStep(rule: SeriesRule, anchor: CivilDate, months: number): CivilDate | null {
  const { year, month, day } = civilDateParts(anchor);
  const target = shiftMonth(year, month, months);
  if (target.year > civilDateParts(LAST_CIVIL_DATE).year) return null;
  const first = civilDate(target.year, target.month, 1);
  if (!first.ok) return null;
  const last = periodOf('month', first.value).to;
  if (last === null) return null;
  const wanted = rule.seriesDay !== null && rule.seriesDay >= 1 ? rule.seriesDay : day;
  const result = civilDate(target.year, target.month, Math.min(wanted, civilDateParts(last).day));
  return result.ok ? result.value : null;
}

/**
 * Step `step` of the Series, counted from `seriesAnchor`, never from the last occurrence.
 * Month and year steps keep the Series day or the last day of a shorter month (Jan 31, Feb 28,
 * Mar 31; Feb 29, Feb 28, Feb 29 in a leap year). Null without an anchor or a repeat, or past year 9999.
 */
export function occurrenceOn(rule: SeriesRule, step: number): CivilDate | null {
  const anchor = seriesAnchor(rule);
  const { repeatEvery: every, repeatUnit: unit } = rule;
  if (anchor === null || every === null || unit === null) return null;
  if (!Number.isInteger(step) || !Number.isInteger(every) || step < 0 || every < 1) return null;
  if (step === 0) return anchor;
  if (unit === 'daily') return dayStep(anchor, step * every);
  if (unit === 'weekly') return dayStep(anchor, 7 * step * every);
  if (unit === 'monthly') return monthStep(rule, anchor, step * every);
  return monthStep(rule, anchor, 12 * step * every);
}

/** A step number at or before the first step landing after `after`, so the search skips ahead. */
function stepEstimate(rule: SeriesRule, anchor: CivilDate, after: CivilDate): number {
  if (compareCivilDates(after, anchor) <= 0) return 0;
  const every = rule.repeatEvery ?? 1;
  const unit = rule.repeatUnit;
  const span =
    unit === 'monthly' || unit === 'yearly'
      ? monthsBetween(anchor, after) / (unit === 'yearly' ? 12 * every : every)
      : daysBetween(anchor, after) / (unit === 'weekly' ? 7 * every : every);
  return Math.max(0, Math.floor(span) - 1);
}

/**
 * The first occurrence strictly after `after`; null when the repeat is missing, the Series
 * ends first, or it would need more than `SERIES_PERIOD_CAP` steps from the anchor.
 */
export function nextDueOn(rule: SeriesRule, after: CivilDate): CivilDate | null {
  const anchor = seriesAnchor(rule);
  if (anchor === null || occurrenceOn(rule, 0) === null) return null;
  for (let step = stepEstimate(rule, anchor, after); step <= SERIES_PERIOD_CAP; step += 1) {
    const date = occurrenceOn(rule, step);
    if (date === null) return null;
    if (compareCivilDates(date, after) <= 0) continue;
    if (rule.repeatEndOn !== null && compareCivilDates(date, rule.repeatEndOn) > 0) return null;
    return date;
  }
  return null;
}
