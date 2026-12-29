import { formatCivilDate } from '../dates/date-display';
import type { CivilDate } from '../dates/civil-date';
import type { RepeatUnit, ScheduleKind } from '../entries/entry';
import type { EntryStatus } from '../entries/entry-facts';

/** The word for a paid Entry, in the Paid status choices and on a paid-off Loan's figure. */
export const PAID_TEXT = 'Paid';

/** The words for the three schedule types, in the Schedule control and the Entry type choices. */
export const SCHEDULE_KIND_LABELS = {
  upcoming: 'Upcoming',
  repeating: 'Repeating',
  subscription: 'Subscription',
} as const satisfies Readonly<Record<ScheduleKind, string>>;

/** The words for each status, in the Paid status choices and on a row. */
export const ENTRY_STATUS_LABELS = {
  posted: PAID_TEXT,
  scheduled: 'Not paid',
  skipped: 'Skipped',
} as const satisfies Readonly<Record<EntryStatus, string>>;

const UNIT_WORD: Record<RepeatUnit, string> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
};

/** 'Every 1 month', 'Every 2 weeks'; the unit is singular at 1. */
export function repeatText(every: number, unit: RepeatUnit): string {
  return `Every ${String(every)} ${UNIT_WORD[unit]}${every === 1 ? '' : 's'}`;
}

/** 'Every 1 month from Jan 5, 2027', with ' until Jun 30, 2027' when the Series ends. */
export function schedulePreviewText(input: {
  every: number;
  unit: RepeatUnit;
  from: CivilDate;
  endOn: CivilDate | null;
}): string {
  const base = `${repeatText(input.every, input.unit)} from ${formatCivilDate(input.from)}`;
  return input.endOn === null ? base : `${base} until ${formatCivilDate(input.endOn)}`;
}
