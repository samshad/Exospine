import type { RepeatUnit } from '../entries/entry';
import type { Budget, BudgetPeriodUnit } from './budget';

/** The schedule pills of the Budget editor, in display order (03 §2.5.4). */
export const SCHEDULE_PRESETS = [
  'ongoing',
  'monthly',
  'weekly',
  'every-2-weeks',
  'yearly',
  'one-time',
  'custom-repeat',
] as const;
export type SchedulePreset = (typeof SCHEDULE_PRESETS)[number];

/** The most "every N" a repeat may have per unit (02 §4.6.5): days 1000, weeks 500, months 100, years 10. */
export const REPEAT_CAPS: Readonly<Record<RepeatUnit, number>> = {
  daily: 1000,
  weekly: 500,
  monthly: 100,
  yearly: 10,
};

/** True for a repeat length that is a whole number of at least 1 (the caps are checked per unit). */
export function isRepeatLength(length: number): boolean {
  return Number.isInteger(length) && length >= 1;
}

export interface StoredSchedule {
  readonly periodUnit: BudgetPeriodUnit;
  readonly periodLength: number;
}

/** The stored unit and length for a pill. `repeat` is read only by `custom-repeat` (default: every 1 day). */
export function scheduleOfPreset(
  preset: SchedulePreset,
  repeat: { readonly unit: RepeatUnit; readonly length: number } = { unit: 'daily', length: 1 },
): StoredSchedule {
  switch (preset) {
    case 'ongoing':
    case 'one-time':
      return { periodUnit: 'custom', periodLength: 1 };
    case 'monthly':
      return { periodUnit: 'monthly', periodLength: 1 };
    case 'weekly':
      return { periodUnit: 'weekly', periodLength: 1 };
    case 'every-2-weeks':
      return { periodUnit: 'weekly', periodLength: 2 };
    case 'yearly':
      return { periodUnit: 'yearly', periodLength: 1 };
    case 'custom-repeat':
      return { periodUnit: repeat.unit, periodLength: repeat.length };
  }
}

/** The pill a stored schedule shows: a custom range with no end is ongoing, with an end one-time. */
export function presetOf(
  budget: Pick<Budget, 'periodUnit' | 'periodLength' | 'endDate'>,
): SchedulePreset {
  const { periodUnit: unit, periodLength: length } = budget;
  if (unit === 'custom') return budget.endDate === null ? 'ongoing' : 'one-time';
  if (unit === 'monthly' && length === 1) return 'monthly';
  if (unit === 'weekly' && length === 1) return 'weekly';
  if (unit === 'weekly' && length === 2) return 'every-2-weeks';
  if (unit === 'yearly' && length === 1) return 'yearly';
  return 'custom-repeat';
}
