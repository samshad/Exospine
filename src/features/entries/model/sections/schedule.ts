import { END_BEFORE_START_TEXT } from '@/shared/lib/repeat-texts';
import {
  type CivilDate,
  checkSchedule,
  type Entry,
  mayHaveSchedule,
  needsMoveQuestion,
  type MoveAnswer,
  type RepeatUnit,
  repeatsInSeries,
  sameRepeat,
  SCHEDULE_FIELDS,
  type ScheduleChoice,
  type ScheduleProblem,
  scheduleFields,
} from '@/domain';

import type { SectionCore, SectionErrors, SectionModel, SectionSlices } from './section-model';
import {
  EVERY_PROBLEM_TEXT,
  MOVE_BACK_TEXT,
  MOVE_LATER_TEXT,
  MOVE_TITLE,
  moveText,
  ONLY_THIS_ONE_TEXT,
  UPCOMING_NOT_FUTURE_TEXT,
} from './schedule-texts';

/** Which choices the Schedule control offers: all four, a waiting Entry's three, a paid Entry's three, or none. */
export type ScheduleShown = 'all' | 'waiting' | 'posted' | 'hidden';

export interface ScheduleSlice {
  choice: ScheduleChoice;
  everyText: string;
  unit: RepeatUnit;
  endOn: CivilDate | null;
  shown: ScheduleShown;
  /** The saved Entry (or an unsaved Duplicate copy) the slice started from; null on a new Entry. */
  stored: Entry | null;
}

/** The choices each `shown` offers, in the control's order. */
export const SHOWN_CHOICES: Readonly<
  Record<Exclude<ScheduleShown, 'hidden'>, readonly ScheduleChoice[]>
> = {
  all: ['none', 'upcoming', 'repeating', 'subscription'],
  waiting: ['upcoming', 'repeating', 'subscription'],
  posted: ['none', 'repeating', 'subscription'],
};

const NONE: ScheduleSlice = {
  choice: 'none',
  everyText: '1',
  unit: 'monthly',
  endOn: null,
  shown: 'all',
  stored: null,
};

/** The slice Add Scheduled opens with (and counts as unedited). */
export const UPCOMING_SEED: ScheduleSlice = { ...NONE, choice: 'upcoming' };

/** The sections' slices Add Scheduled opens with: the Schedule on Upcoming. */
export const UPCOMING_SLICES: SectionSlices = { schedule: UPCOMING_SEED };

/** Whether the choice repeats in a Series (Repeating or Subscription), by the domain's one rule. */
export const isSeries = (choice: ScheduleChoice): boolean =>
  choice !== 'none' && repeatsInSeries({ scheduleKind: choice });

/**
 * The repeat length of a Series choice when `checkSchedule` accepts its Every, else null (for the
 * preview and the patch). Every does not depend on the dates, so `date` stands in for both.
 */
export function everyOf(slice: ScheduleSlice, date: CivilDate): number | null {
  if (!isSeries(slice.choice)) return null;
  const problems = checkSchedule({
    choice: slice.choice,
    everyText: slice.everyText,
    endOn: null,
    date,
    today: date,
    storedDueOn: null,
  });
  return problems.includes('every') ? null : Number(slice.everyText.trim());
}

/** The core form's date: the Entry's `date`, the Transfer's `occurredOn`. */
export const coreDate = (core: SectionCore): CivilDate =>
  core.form === 'entry' ? core.core.date : core.core.occurredOn;

function started(stored: Entry, shown: ScheduleShown): ScheduleSlice {
  return {
    choice: stored.scheduleKind ?? 'none',
    everyText: String(stored.repeatEvery ?? 1),
    unit: stored.repeatUnit ?? 'monthly',
    endOn: stored.repeatEndOn,
    shown,
    stored,
  };
}

function shownFor(stored: Entry, isCopy: boolean): ScheduleShown {
  if (!mayHaveSchedule(stored.kind)) return 'hidden';
  if (stored.status === 'scheduled') return 'waiting';
  // An unsaved Duplicate copy: kind and repeat kept, no Due Date yet (story 54).
  if (isCopy && stored.scheduleKind !== null) return 'all';
  if (stored.scheduleKind === null && stored.dueOn === null) return 'posted';
  return 'hidden';
}

const PROBLEM_TEXT: Readonly<Record<ScheduleProblem, string>> = {
  every: EVERY_PROBLEM_TEXT,
  'end-before-start': END_BEFORE_START_TEXT,
  'upcoming-not-future': UPCOMING_NOT_FUTURE_TEXT,
};

function intentOf(slice: ScheduleSlice, date: CivilDate) {
  const series = isSeries(slice.choice);
  return {
    choice: slice.choice,
    every: everyOf(slice, date),
    unit: series ? slice.unit : null,
    endOn: series ? slice.endOn : null,
  };
}

/** The Schedule section: none, Upcoming, Repeating or Subscription, kept on both forms (02 §4.10). */
export const scheduleSection: SectionModel<
  ScheduleSlice,
  (typeof SCHEDULE_FIELDS)[number],
  MoveAnswer
> = {
  id: 'schedule',
  forms: 'both',
  slot: 'details',
  row: 14,
  place: 0,
  fields: SCHEDULE_FIELDS,
  focusTarget: '#entry-schedule',
  start: (stored, ctx) => (stored === null ? NONE : started(stored, shownFor(stored, ctx.isCopy))),
  contextFacts: (slice) => ({ scheduled: slice.choice !== 'none' }),
  dirty: (slice, initial) =>
    slice.choice !== initial.choice ||
    slice.everyText !== initial.everyText ||
    slice.unit !== initial.unit ||
    slice.endOn !== initial.endOn,
  validate(slice, core, ctx): SectionErrors {
    if (slice.shown === 'hidden' || (ctx.loanKind ?? null) !== null) return {};
    const [first] = checkSchedule({
      choice: slice.choice,
      everyText: slice.everyText,
      endOn: slice.endOn,
      date: coreDate(core),
      today: ctx.today,
      storedDueOn: slice.stored?.dueOn ?? null,
    });
    return first === undefined ? {} : { schedule: PROBLEM_TEXT[first] };
  },
  patch(slice, core, answer, ctx) {
    const { stored } = slice;
    // A loan row never repeats or waits: its Installments follow the Loan's plan (plan §3).
    if (slice.shown === 'hidden' || (ctx.loanKind ?? null) !== null) {
      // A paid or skipped occurrence keeps its Due Date and kind (stories 21, 36).
      return {
        scheduleKind: stored?.scheduleKind ?? null,
        dueOn: stored?.dueOn ?? null,
        repeatEvery: stored?.repeatEvery ?? null,
        repeatUnit: stored?.repeatUnit ?? null,
        repeatEndOn: stored?.repeatEndOn ?? null,
        seriesOn: stored?.seriesOn ?? null,
        seriesDay: stored?.seriesDay ?? null,
      };
    }
    const date = coreDate(core);
    return scheduleFields(intentOf(slice, date), { date, stored, move: answer });
  },
  next: () => NONE,
  question(slice, core, stored) {
    if (slice.shown === 'hidden' || !isSeries(slice.choice)) return null;
    const date = coreDate(core);
    if (!needsMoveQuestion(stored, date)) return null;
    // A changed repeat restarts the Series at this date, so there is nothing to choose (story 31).
    if (stored !== null && !sameRepeat(stored, intentOf(slice, date))) return null;
    return {
      title: MOVE_TITLE,
      text: moveText(core.form),
      choices: [
        { kind: 'answer', label: ONLY_THIS_ONE_TEXT, answer: 'only-this' },
        { kind: 'answer', label: MOVE_LATER_TEXT, answer: 'this-and-later' },
        { kind: 'back', label: MOVE_BACK_TEXT },
      ],
      safe: 2,
    };
  },
};
