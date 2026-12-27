import type { PeriodKind } from '@/domain';

const STEP_UNITS: Partial<Record<PeriodKind, string>> = {
  week: 'week',
  quarter: 'quarter',
  year: 'year',
  cycle: 'cycle',
};

/** "Previous month", "Next cycle" and so on: the arrow name for the kind shown. */
export function stepLabel(step: -1 | 1, kind: PeriodKind): string {
  const unit = STEP_UNITS[kind] ?? 'month';
  return `${step < 0 ? 'Previous' : 'Next'} ${unit}`;
}

/** The arrow names when the period's own unit is not shown (Budgets, the report's selector). */
export const PREVIOUS_PERIOD_TEXT = 'Previous period';
export const NEXT_PERIOD_TEXT = 'Next period';
/** The hint under the report's period selector while it follows the calendar. */
export const MOVES_WITH_CALENDAR_TEXT = 'moves with the calendar';
/** The menu item that opens the date-range dialog. */
export const CUSTOM_PERIOD_TEXT = 'Custom';

export const CYCLE_SETTINGS_TEXT = 'Cycle settings';
/** The Cycle word: the period tab and the Cycle dialog's title. */
export const CYCLE_TEXT = 'Cycle';
export const CYCLE_LIST_LABEL = 'Cycle start day';
export const CYCLE_SAVE_FAILED_TEXT = 'Could not save your cycle start day.';

export function cycleDayText(day: number): string {
  return `Day ${String(day)}`;
}
