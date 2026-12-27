import {
  type AutoPaySettings,
  type CurrencyCode,
  DEFAULT_AUTO_PAY_SETTINGS,
  DEFAULT_FORMATTING_SETTINGS,
  type FormattingSettings,
  isCycleStartDay,
  numberFormatOf,
  parseCurrencyCode,
  parseCycleStartDay,
  parseOlderTypedMarks,
  parseRetention,
  parseWholeNumberInRange,
  type PercentPrecision,
  type RetentionDays,
  type ShortNumberStyle,
  type TimeFormat,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { placeholders, upsertStamp } from './sql-fragment';
import { SETTING_COLUMNS } from './table-columns';

/** Keys of the synced settings table; grows in later milestones. */
export type SyncedSettingKey =
  | 'mainCurrency'
  | 'autoAddTitles'
  | 'taxEnabled'
  | 'recentlyDeletedRetentionDays'
  | 'customNumberFormat'
  | 'thousandsSeparator'
  | 'decimalSeparator'
  | 'symbolFirst'
  | 'shortNumbers'
  | 'percentPrecision'
  | 'timeFormat'
  | 'firstDayOfWeek'
  | 'olderTypedMarks'
  | 'cycleStartDay'
  | 'autoPayUpcoming'
  | 'autoPayRepeating'
  | 'autoPaySubscriptions'
  | 'autoPayOriginalDay';

function upsertSettingStatement(key: SyncedSettingKey, value: string, now: UtcMillis): Statement {
  return {
    sql: `INSERT INTO synced_settings (${SETTING_COLUMNS.join(', ')}) VALUES (?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value,
        ${upsertStamp('synced_settings')}`,
    params: [key, value, now],
  };
}

async function readSetting(client: ReadClient, key: SyncedSettingKey): Promise<string | undefined> {
  const rows = await client.query<{ value: string }>(
    'SELECT value FROM synced_settings WHERE key = ?',
    [key],
  );
  return rows[0]?.value;
}

/** The stored value of each of `keys` that has a row. */
async function readSettings(
  client: ReadClient,
  keys: readonly SyncedSettingKey[],
): Promise<Map<string, string>> {
  const rows = await client.query<{ key: string; value: string }>(
    `SELECT key, value FROM synced_settings WHERE key IN (${placeholders(keys.length)})`,
    [...keys],
  );
  return new Map(rows.map((row) => [row.key, row.value]));
}

const MAIN_CURRENCY: SyncedSettingKey = 'mainCurrency';

export async function getMainCurrency(client: ReadClient): Promise<CurrencyCode | null> {
  const value = await readSetting(client, MAIN_CURRENCY);
  if (value === undefined) return null;
  const parsed = parseCurrencyCode(value);
  return parsed.ok ? parsed.value : null;
}

/** Upsert only: the Main Currency can change but is never cleared. */
export function setMainCurrencyStatement(code: CurrencyCode, now: UtcMillis): Statement {
  return upsertSettingStatement(MAIN_CURRENCY, code, now);
}

const AUTO_ADD_TITLES: SyncedSettingKey = 'autoAddTitles';

/** Stored as 'true' or 'false'; no row, or anything else, reads as on (02 §2.17). */
export async function getAutoAddTitles(client: ReadClient): Promise<boolean> {
  return (await readSetting(client, AUTO_ADD_TITLES)) !== 'false';
}

export function setAutoAddTitlesStatement(value: boolean, now: UtcMillis): Statement {
  return upsertSettingStatement(AUTO_ADD_TITLES, value ? 'true' : 'false', now);
}

const TAX_ENABLED: SyncedSettingKey = 'taxEnabled';

/** The app-wide Tax switch, stored 'true' or 'false'; no row, or anything but 'true', reads as off. */
export async function getTaxEnabled(client: ReadClient): Promise<boolean> {
  return (await readSetting(client, TAX_ENABLED)) === 'true';
}

export function setTaxEnabledStatement(value: boolean, now: UtcMillis): Statement {
  return upsertSettingStatement(TAX_ENABLED, value ? 'true' : 'false', now);
}

const CYCLE_START_DAY: SyncedSettingKey = 'cycleStartDay';

/** The one app-wide Cycle start day, stored "1" to "31"; no row or a bad value reads as 1. */
export async function getCycleStartDay(client: ReadClient): Promise<number> {
  return parseCycleStartDay(await readSetting(client, CYCLE_START_DAY));
}

/** Throws RangeError for anything but a whole day 1 to 31, so a bad value is never stored. */
export function setCycleStartDayStatement(day: number, now: UtcMillis): Statement {
  if (!isCycleStartDay(day)) throw new RangeError('cycle-start-day-out-of-range');
  return upsertSettingStatement(CYCLE_START_DAY, String(day), now);
}

const RETENTION_DAYS: SyncedSettingKey = 'recentlyDeletedRetentionDays';

/** "Keep for" days of Recently Deleted: 7, 15 or 30; no row or a bad value reads as 30. */
export async function getRecentlyDeletedRetention(client: ReadClient): Promise<RetentionDays> {
  return parseRetention(await readSetting(client, RETENTION_DAYS));
}

export function setRecentlyDeletedRetentionStatement(
  days: RetentionDays,
  now: UtcMillis,
): Statement {
  return upsertSettingStatement(RETENTION_DAYS, String(days), now);
}

const OLDER_TYPED_MARKS: SyncedSettingKey = 'olderTypedMarks';

const FORMATTING_KEYS: readonly SyncedSettingKey[] = [
  'customNumberFormat',
  'thousandsSeparator',
  'decimalSeparator',
  'symbolFirst',
  'shortNumbers',
  'percentPrecision',
  'timeFormat',
  'firstDayOfWeek',
  OLDER_TYPED_MARKS,
];

function parseShortNumbers(value: string | undefined): ShortNumberStyle {
  return value === 'compact' ? 'compact' : DEFAULT_FORMATTING_SETTINGS.shortNumbers;
}

function parsePercentPrecision(value: string | undefined): PercentPrecision {
  if (value === '0') return 0;
  if (value === '1') return 1;
  if (value === '2') return 2;
  return DEFAULT_FORMATTING_SETTINGS.percentPrecision;
}

function parseTimeFormat(value: string | undefined): TimeFormat {
  if (value === '12-hour' || value === '24-hour' || value === 'system') return value;
  return DEFAULT_FORMATTING_SETTINGS.timeFormat;
}

function parseFirstDayOfWeek(value: string | undefined): number {
  return parseWholeNumberInRange(value, -1, 6, DEFAULT_FORMATTING_SETTINGS.firstDayOfWeek);
}

/** Reads all 8 formatting & regional settings and the older marks from `synced_settings`, falling back to defaults. */
export async function getFormattingSettings(client: ReadClient): Promise<FormattingSettings> {
  const byKey = await readSettings(client, FORMATTING_KEYS);
  const olderTypedMarks = parseOlderTypedMarks(byKey.get(OLDER_TYPED_MARKS));
  return {
    ...numberFormatOf((key) => byKey.get(key)),
    symbolFirst: byKey.get('symbolFirst') !== 'false',
    shortNumbers: parseShortNumbers(byKey.get('shortNumbers')),
    percentPrecision: parsePercentPrecision(byKey.get('percentPrecision')),
    timeFormat: parseTimeFormat(byKey.get('timeFormat')),
    firstDayOfWeek: parseFirstDayOfWeek(byKey.get('firstDayOfWeek')),
    ...(olderTypedMarks && { olderTypedMarks }),
  };
}

/**
 * Keeps the three stored format rows as they stand now, unless an earlier change already did
 * (ADR 0047). It reads them when the save lands, so it is right however long the save waited.
 */
function pinOlderTypedMarksStatement(now: UtcMillis): Statement {
  const stored = '(SELECT value FROM synced_settings WHERE key = ?)';
  return {
    sql: `INSERT INTO synced_settings (${SETTING_COLUMNS.join(', ')})
      SELECT ?, json_object('customNumberFormat', ${stored}, 'thousandsSeparator', ${stored},
        'decimalSeparator', ${stored}), ?
      WHERE NOT EXISTS (SELECT 1 FROM synced_settings WHERE key = ?)`,
    params: [
      OLDER_TYPED_MARKS,
      'customNumberFormat',
      'thousandsSeparator',
      'decimalSeparator',
      now,
      OLDER_TYPED_MARKS,
    ],
  };
}

/**
 * Builds upsert statements for every defined field in `patch`. A change of the number format
 * first keeps the marks until then, in the same save.
 */
export function setFormattingSettingsStatements(
  patch: Partial<Omit<FormattingSettings, 'olderTypedMarks'>>,
  now: UtcMillis,
): Statement[] {
  const statements: Statement[] = [];
  if (
    patch.customNumberFormat !== undefined ||
    patch.thousandsSeparator !== undefined ||
    patch.decimalSeparator !== undefined
  ) {
    statements.push(pinOlderTypedMarksStatement(now));
  }
  if (patch.customNumberFormat !== undefined) {
    statements.push(
      upsertSettingStatement(
        'customNumberFormat',
        patch.customNumberFormat ? 'true' : 'false',
        now,
      ),
    );
  }
  if (patch.thousandsSeparator !== undefined) {
    statements.push(upsertSettingStatement('thousandsSeparator', patch.thousandsSeparator, now));
  }
  if (patch.decimalSeparator !== undefined) {
    statements.push(upsertSettingStatement('decimalSeparator', patch.decimalSeparator, now));
  }
  if (patch.symbolFirst !== undefined) {
    statements.push(
      upsertSettingStatement('symbolFirst', patch.symbolFirst ? 'true' : 'false', now),
    );
  }
  if (patch.shortNumbers !== undefined) {
    statements.push(upsertSettingStatement('shortNumbers', patch.shortNumbers, now));
  }
  if (patch.percentPrecision !== undefined) {
    statements.push(
      upsertSettingStatement('percentPrecision', String(patch.percentPrecision), now),
    );
  }
  if (patch.timeFormat !== undefined) {
    statements.push(upsertSettingStatement('timeFormat', patch.timeFormat, now));
  }
  if (patch.firstDayOfWeek !== undefined) {
    statements.push(upsertSettingStatement('firstDayOfWeek', String(patch.firstDayOfWeek), now));
  }
  return statements;
}

const AUTO_PAY_KEYS = {
  upcoming: 'autoPayUpcoming',
  repeating: 'autoPayRepeating',
  subscriptions: 'autoPaySubscriptions',
  originalDay: 'autoPayOriginalDay',
} as const satisfies Record<keyof AutoPaySettings, SyncedSettingKey>;

/**
 * The four Scheduled-entries switches. Stored as 'true' or 'false'; no row, or anything else,
 * reads as the switch's default (02 §2.17).
 */
export async function getAutoPaySettings(client: ReadClient): Promise<AutoPaySettings> {
  const byKey = await readSettings(client, Object.values(AUTO_PAY_KEYS));
  const read = (name: keyof AutoPaySettings): boolean => {
    const stored = byKey.get(AUTO_PAY_KEYS[name]);
    if (stored === 'true') return true;
    return stored === 'false' ? false : DEFAULT_AUTO_PAY_SETTINGS[name];
  };
  return {
    upcoming: read('upcoming'),
    repeating: read('repeating'),
    subscriptions: read('subscriptions'),
    originalDay: read('originalDay'),
  };
}

export function setAutoPaySettingStatement(
  key: keyof AutoPaySettings,
  value: boolean,
  now: UtcMillis,
): Statement {
  return upsertSettingStatement(AUTO_PAY_KEYS[key], value ? 'true' : 'false', now);
}
