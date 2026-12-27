import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import type { Entry, EntryId, RepeatUnit } from '../entries/entry';
import { mayHaveSchedule } from '../entries/entry-kind-rules';
import { repeatsInSeries, rescheduleFields, seriesDayOf, type MoveAnswer } from './reschedule';
import { nextDueDate, nextOccurrence } from './resolution';
import type { ScheduleChoice } from './schedule-form';

export interface ScheduleIntent {
  readonly choice: ScheduleChoice;
  readonly every: number | null;
  readonly unit: RepeatUnit | null;
  readonly endOn: CivilDate | null;
}

/** The columns the Schedule section writes; never `status` (story 113). */
export const SCHEDULE_FIELDS = [
  'scheduleKind',
  'dueOn',
  'repeatEvery',
  'repeatUnit',
  'repeatEndOn',
  'seriesOn',
  'seriesDay',
] as const;

type ScheduleFields = Pick<Entry, (typeof SCHEDULE_FIELDS)[number]>;

const NO_SCHEDULE: ScheduleFields = {
  scheduleKind: null,
  dueOn: null,
  repeatEvery: null,
  repeatUnit: null,
  repeatEndOn: null,
  seriesOn: null,
  seriesDay: null,
};

export function sameRepeat(stored: Entry, intent: ScheduleIntent): boolean {
  return (
    stored.repeatEvery === intent.every &&
    stored.repeatUnit === intent.unit &&
    stored.repeatEndOn === intent.endOn
  );
}

/**
 * What the Schedule section writes. "None" clears everything; a new schedule starts a Series at
 * `date`; a waiting Entry whose repeat changed restarts the Series at this Due date (story 31); a
 * waiting Entry with the same repeat only moves (02 §4.10.8); Upcoming holds no repeat (story 24).
 */
export function scheduleFields(
  intent: ScheduleIntent,
  ctx: { date: CivilDate; stored: Entry | null; move: MoveAnswer | null },
): ScheduleFields {
  const { choice } = intent;
  const { date, stored } = ctx;
  if (choice === 'none') return NO_SCHEDULE;
  if (choice === 'upcoming') return { ...NO_SCHEDULE, scheduleKind: 'upcoming', dueOn: date };
  const waitingSeries =
    stored !== null &&
    stored.status === 'scheduled' &&
    repeatsInSeries(stored) &&
    sameRepeat(stored, intent);
  if (waitingSeries) {
    const moved =
      date === stored.dueOn ? stored : { ...stored, ...rescheduleFields(stored, date, ctx.move) };
    return {
      scheduleKind: choice,
      dueOn: moved.dueOn,
      repeatEvery: intent.every,
      repeatUnit: intent.unit,
      repeatEndOn: intent.endOn,
      seriesOn: moved.seriesOn,
      seriesDay: moved.seriesDay,
    };
  }
  return {
    scheduleKind: choice,
    dueOn: date,
    repeatEvery: intent.every,
    repeatUnit: intent.unit,
    repeatEndOn: intent.endOn,
    seriesOn: date,
    seriesDay: seriesDayOf(date),
  };
}

export interface FinishContext {
  readonly isNew: boolean;
  readonly today: CivilDate;
  readonly nextIds: readonly EntryId[];
  readonly nextGroup: string | null;
  readonly now: UtcMillis;
  /**
   * The stored row was already paid or skipped with a schedule, so this save starts no Series and
   * makes no next bill. Only a row that this save makes wait still gets its Series and dates.
   */
  readonly storedWasDoneSchedule: boolean;
}

/** Whether a stored row is already paid or skipped and has a schedule kind; null is a new Entry. */
export function isDoneSchedule(stored: Entry | null): boolean {
  return stored !== null && stored.status !== 'scheduled' && stored.scheduleKind !== null;
}

export type ScheduledSaveField = 'status' | 'seriesId' | 'nextOccurrenceCreated';

/** A stored waiting row passes through; one that first gains a Series gets its `seriesId` (story 11). */
function finishWaiting(rows: readonly Entry[], first: Entry) {
  if (!repeatsInSeries(first) || first.seriesId !== null) {
    return { rows: [...rows], next: [] as Entry[], extraFields: [] as ScheduledSaveField[] };
  }
  const seriesId = first.id;
  return {
    rows: rows.map((row) => ({ ...row, seriesId })),
    next: [] as Entry[],
    extraFields: ['seriesId'] as ScheduledSaveField[],
  };
}

/**
 * The schedule dates of a row that starts to wait: it is due on its own date, the one the person
 * picked. When no bill is to come after it (the next is made already, or its Series ended), only this
 * one moves; else its Series starts there.
 */
function waitingDates(row: Entry): Partial<ScheduleFields> {
  if (row.scheduleKind === null || row.dueOn === row.occurredOn) return {};
  if (row.dueOn !== null && nextDueDate(row) === null) {
    return rescheduleFields(row, row.occurredOn, 'only-this');
  }
  const intent: ScheduleIntent = {
    choice: row.scheduleKind,
    every: row.repeatEvery,
    unit: row.repeatUnit,
    endOn: row.repeatEndOn,
  };
  return scheduleFields(intent, { date: row.occurredOn, stored: null, move: null });
}

/**
 * What Save finishes after the Schedule section's fields are built. `rows` are one Entry or both
 * Transfer halves. A new Entry with a kind and a date after today is saved waiting; a Repeating or
 * Subscription Entry dated today or earlier stays paid and its next occurrence is made (Q8, story
 * 20); a new Series gets its `seriesId` (story 11). A stored waiting row passes through unchanged.
 * `extraFields` names the columns an edit must also write.
 */
export function finishScheduledSave(
  rows: readonly Entry[],
  ctx: FinishContext,
): { rows: Entry[]; next: Entry[]; extraFields: readonly ScheduledSaveField[] } {
  const first = rows[0];
  if (first === undefined || first.scheduleKind === null || !mayHaveSchedule(first.kind)) {
    return { rows: [...rows], next: [], extraFields: [] };
  }
  if (first.status === 'scheduled') return finishWaiting(rows, first);
  const waits = ctx.isNew && compareCivilDates(first.occurredOn, ctx.today) > 0;
  const startsNothing = ctx.storedWasDoneSchedule && !waits;
  const gainsSeries = !startsNothing && repeatsInSeries(first) && first.seriesId === null;
  const seriesId = first.seriesId ?? first.id;
  const staged = rows.map((row) => ({
    ...row,
    ...(waits ? waitingDates(row) : {}),
    status: waits ? ('scheduled' as const) : row.status,
    seriesId: !startsNothing && repeatsInSeries(row) ? (row.seriesId ?? seriesId) : row.seriesId,
  }));
  const makesNext =
    !startsNothing &&
    !waits &&
    first.status === 'posted' &&
    (ctx.isNew || gainsSeries) &&
    nextDueDate(first) !== null;
  const nextDue = makesNext ? nextDueDate(first) : null;
  const ids = rows.map((_, index) => ctx.nextIds[index]);
  const canMake = nextDue !== null && ids.every((id) => id !== undefined);
  const done = canMake ? staged.map((row) => ({ ...row, nextOccurrenceCreated: true })) : staged;
  const next = canMake
    ? rows.flatMap((row, index) => {
        const id = ids[index];
        const source = done[index];
        if (id === undefined || source === undefined) return [];
        const group = row.transferGroup === null ? null : ctx.nextGroup;
        return [
          nextOccurrence(source, source, {
            id,
            dueOn: nextDue,
            transferGroup: group,
            now: ctx.now,
          }),
        ];
      })
    : [];
  const extraFields: ScheduledSaveField[] = [];
  if (waits) extraFields.push('status');
  if (gainsSeries) extraFields.push('seriesId');
  if (canMake) extraFields.push('nextOccurrenceCreated');
  return { rows: done, next, extraFields };
}
