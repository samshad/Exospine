import { type CivilDate, formatCivilDate, GO_BACK_TEXT, type ScheduleChoice } from '@/domain';

/** The Schedule control's label and its choices (03 §2.3.2; ADR 0030). */
export const SCHEDULE_LABEL = 'Schedule';
export const SCHEDULE_CHOICE_LABELS: Readonly<Record<ScheduleChoice, string>> = {
  none: 'None',
  upcoming: 'Upcoming',
  repeating: 'Repeating',
  subscription: 'Subscription',
};

export const NO_END_DATE_TEXT = 'No end date';
export const END_DATE_LABEL = 'End date';
export const CLEAR_END_DATE_TEXT = 'Clear end date';
export const endsText = (date: CivilDate): string => `Ends ${formatCivilDate(date)}`;

export const UPCOMING_NOT_FUTURE_TEXT = 'Pick a date after today for an Upcoming entry.';
export const EVERY_PROBLEM_TEXT = 'Enter a repeat length of 1 or more';

export const MOVE_TITLE = 'Move which ones?';
export const moveText = (form: 'entry' | 'transfer'): string =>
  form === 'entry' ? 'This entry repeats.' : 'This transfer repeats.';
/** The answer that changes this occurrence only (Move which ones? and Use ... for later ones too?). */
export const ONLY_THIS_ONE_TEXT = 'Only this one';
export const MOVE_LATER_TEXT = 'This and later ones';
export const MOVE_BACK_TEXT = GO_BACK_TEXT;
