import { formatCivilDate } from '../dates/date-display';
import type { CivilDate } from '../dates/civil-date';
import type { RepeatUnit } from '../entries/entry';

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
