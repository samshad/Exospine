import { type CivilDate, formatCivilDate, type WaitingWindow } from '@/domain';
import { DUE_LATER_TEXT, OVERDUE_TEXT } from '@/shared/lib/common-texts';

export { SCHEDULED_TEXT as SCHEDULED_TITLE } from '@/shared/lib/common-texts';
export const ADD_SCHEDULED_TEXT = 'Add Scheduled';
export const NOTHING_SCHEDULED_TEXT = 'Nothing scheduled. Add a bill or income you expect.';
export const NOTHING_OVERDUE_TEXT = 'Nothing overdue.';

export const GROUP_HEADING: Readonly<Record<WaitingWindow, string>> = {
  overdue: OVERDUE_TEXT,
  'due-today': 'Due today',
  'due-later': DUE_LATER_TEXT,
};

/** "due Dec 10, 2026". */
export function dueText(date: CivilDate): string {
  return `due ${formatCivilDate(date)}`;
}

/** The Overview Due Strip's region name. */
export const DUE_STRIP_LABEL = 'Due now';
/** The tooltip on Skip, on Scheduled and in the Due Strip. */
export const SKIP_TOOLTIP_TEXT = 'Skip this occurrence';
