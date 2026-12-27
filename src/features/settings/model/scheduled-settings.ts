import { type AutoPaySettings, DEFAULT_AUTO_PAY_SETTINGS } from '@/domain';

export type ScheduledSettingKey = keyof AutoPaySettings;

export interface ScheduledSettingRow {
  readonly key: ScheduledSettingKey;
  readonly label: string;
  readonly caption?: string;
}

/** The three switches, one per kind of waiting Entry (plan §9). */
export const KIND_SWITCH_ROWS: readonly ScheduledSettingRow[] = [
  { key: 'upcoming', label: 'Automatically pay Upcoming' },
  { key: 'repeating', label: 'Automatically pay Repeating' },
  { key: 'subscriptions', label: 'Automatically pay Subscriptions' },
];

export const ORIGINAL_DAY_ROW: ScheduledSettingRow = {
  key: 'originalDay',
  label: 'Mark as paid on original day',
  caption: "Keep the scheduled entry's due date instead of today's date.",
};

/** The rows to show: the original-day row only while one of the three switches is on. */
export function visibleScheduledRows(
  settings: AutoPaySettings = DEFAULT_AUTO_PAY_SETTINGS,
): readonly ScheduledSettingRow[] {
  const anyOn = KIND_SWITCH_ROWS.some((row) => settings[row.key]);
  return anyOn ? [...KIND_SWITCH_ROWS, ORIGINAL_DAY_ROW] : KIND_SWITCH_ROWS;
}

/** What the Scheduled-entries rows need: values, rows to show, and the toggle callback. */
export interface ScheduledSettingsState {
  readonly rows: readonly ScheduledSettingRow[];
  readonly values: AutoPaySettings;
  readonly isPending: boolean;
  readonly savedKey: ScheduledSettingKey | null;
  readonly onToggle: (key: ScheduledSettingKey, value: boolean) => void;
}
