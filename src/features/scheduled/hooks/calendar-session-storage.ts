import type { CivilDate, CurrencyCode } from '@/domain';
import { historySession } from '@/shared/lib/history-session';

/** What the person picked on the Calendar: a month, a day, a currency chip (each null until picked). */
export interface CalendarPicked {
  readonly month: CivilDate | null;
  readonly day: CivilDate | null;
  readonly chip: CurrencyCode | null;
}

export const NOTHING_PICKED: CalendarPicked = { month: null, day: null, chip: null };

const isPart = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

function isPicked(value: unknown): value is CalendarPicked {
  return (
    typeof value === 'object' &&
    value !== null &&
    'month' in value &&
    'day' in value &&
    'chip' in value &&
    isPart(value.month) &&
    isPart(value.day) &&
    isPart(value.chip)
  );
}

const store = historySession<CalendarPicked>({
  prefix: 'calendar-day:',
  isValue: isPicked,
  empty: NOTHING_PICKED,
  isEmpty: (picked) => picked.month === null && picked.day === null && picked.chip === null,
});

/** The picks saved for one history entry; nothing picked when none or when storage fails. */
export const readPicked = store.read;

/** Saves the picks for a history entry; nothing picked removes them. A full or blocked store is skipped. */
export const writePicked = store.write;
