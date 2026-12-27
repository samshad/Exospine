// @vitest-environment node
import {
  customReportStateJson,
  DEFAULT_MARKS,
  olderTypedMarksOf,
  resolveNumberMarks,
  utcMillis,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import {
  getFormattingSettings,
  setFormattingSettingsStatements,
} from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { reportStateOf } from '../testing/saved-report-fixture';

let database: Database;
/** The writing client under the Save Tracker. */
let client: MemoryClient;

beforeEach(async () => {
  client = await createMemoryClient();
  database = await openBinDatabase(() => Promise.resolve(client));
});
afterEach(async () => {
  database.tracker.stop();
  await client.close();
});

const DOT_COMMA = { customNumberFormat: true, thousandsSeparator: '.', decimalSeparator: ',' };
const SPACE_COMMA = { ...DOT_COMMA, thousandsSeparator: ' ' };
const APOSTROPHE = { customNumberFormat: true, thousandsSeparator: "'", decimalSeparator: '.' };

/** One press in Settings, Formatting: each set of fields waits under its own save key. */
const change = (patch: Parameters<typeof setFormattingSettingsStatements>[0], at = 1000) =>
  database.tracker.write(
    saveKeys.formatting(Object.keys(patch)),
    setFormattingSettingsStatements(patch, utcMillis(at)),
  );

/** The database refuses each write to `table` that `when` holds for, until the result is called. */
async function refuseWrites(table: string, when: string): Promise<() => Promise<void>> {
  const run = (sql: string) => client.transaction([{ sql }]);
  for (const event of ['INSERT', 'UPDATE']) {
    await run(`CREATE TRIGGER refuse_${event} BEFORE ${event} ON ${table} WHEN ${when}
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
  }
  return async () => {
    await run('DROP TRIGGER refuse_INSERT');
    await run('DROP TRIGGER refuse_UPDATE');
  };
}

/** The next save fails: before anything is stored, or after all of it is stored. */
function failNextSave(stored: 'nothing stored' | 'answer lost'): void {
  const transaction = client.transaction.bind(client);
  client.transaction = async (statements) => {
    client.transaction = transaction;
    if (stored === 'answer lost') await transaction(statements);
    throw new Error('no answer');
  };
}

const formatRows = () =>
  database.client.query(
    `SELECT key, value FROM synced_settings
     WHERE key IN ('olderTypedMarks', 'customNumberFormat', 'thousandsSeparator', 'decimalSeparator')
     ORDER BY key`,
  );

async function marks() {
  const settings = await getFormattingSettings(database.client);
  return { today: resolveNumberMarks(settings), older: olderTypedMarksOf(settings) };
}

const CHANGED = { today: { thousands: '.', decimal: ',' }, older: DEFAULT_MARKS };

describe('a format change that fails', () => {
  it('a refused save stores neither the format nor the older marks', async () => {
    const lift = await refuseWrites('synced_settings', "NEW.key = 'decimalSeparator'");
    expect(await change(DOT_COMMA)).toEqual({ saved: false });
    expect(await formatRows()).toEqual([]);

    await lift();
    expect(await database.tracker.flush()).toBe(true);
    expect(await marks()).toEqual(CHANGED);
  });

  it('refused older marks hold back the format too', async () => {
    await refuseWrites('synced_settings', "NEW.key = 'olderTypedMarks'");
    expect(await change(DOT_COMMA)).toEqual({ saved: false });
    expect(await formatRows()).toEqual([]);
  });

  it.each(['nothing stored', 'answer lost'] as const)(
    'with %s, the retry ends with the new format and the marks before it',
    async (stored) => {
      failNextSave(stored);
      expect(await change(DOT_COMMA)).toEqual({ saved: false });
      expect(await formatRows()).toHaveLength(stored === 'answer lost' ? 4 : 0);

      expect(await database.tracker.flush()).toBe(true);
      expect(await marks()).toEqual(CHANGED);
    },
  );
});

describe('two format changes that wait', () => {
  it('both land later, and the marks before the first one stay', async () => {
    const lift = await refuseWrites('synced_settings', '1');
    await change(DOT_COMMA);
    await change({ customNumberFormat: false }, 2000);
    expect(database.tracker.getState().unsavedCount).toBe(2);
    expect(await formatRows()).toEqual([]);

    await lift();
    expect(await database.tracker.flush()).toBe(true);
    expect(await marks()).toEqual({ today: DEFAULT_MARKS, older: DEFAULT_MARKS });
  });

  it('the one that lands first keeps the rows stored then, not those of the one that waits', async () => {
    await client.transaction(
      // The rows of a person whose format is older than this version, so without older marks.
      setFormattingSettingsStatements(DOT_COMMA, utcMillis(1)).slice(1),
    );
    const lift = await refuseWrites('synced_settings', "NEW.value = ' '");
    await change(SPACE_COMMA);
    await change({ customNumberFormat: false }, 2000);
    const before = { thousands: '.', decimal: ',' };
    expect(await marks()).toEqual({ today: DEFAULT_MARKS, older: before });

    await lift();
    expect(await database.tracker.flush()).toBe(true);
    expect(await marks()).toEqual({ today: { thousands: ' ', decimal: ',' }, older: before });
  });

  it('stored twice because each answer was lost, they leave the marks before the first', async () => {
    failNextSave('answer lost');
    expect(await change(DOT_COMMA)).toEqual({ saved: false });
    failNextSave('answer lost');
    await change({ decimalSeparator: "'" }, 2000);
    expect(database.tracker.getState().unsavedCount).toBe(1);
    expect((await marks()).older).toEqual(DEFAULT_MARKS);

    expect(await database.tracker.flush()).toBe(true);
    expect((await marks()).older).toEqual(DEFAULT_MARKS);
  });

  it('a tab that closes between them leaves whole marks, and the next tab keeps them', async () => {
    const lift = await refuseWrites('synced_settings', "NEW.value = ' '");
    await change(SPACE_COMMA);
    await change({ customNumberFormat: true, decimalSeparator: "'" }, 2000);
    const landed = { today: { thousands: ',', decimal: "'" }, older: DEFAULT_MARKS };
    expect(await marks()).toEqual(landed);
    database.tracker.stop();
    await lift();
    expect(await database.tracker.flush()).toBe(false);
    expect(await marks()).toEqual(landed);

    const next = createSaveTracker({ client, storage: createMemoryStorage() });
    await next.write(
      saveKeys.formatting(Object.keys(SPACE_COMMA)),
      setFormattingSettingsStatements(SPACE_COMMA, utcMillis(4000)),
    );
    expect(await marks()).toEqual({ ...landed, today: { thousands: ' ', decimal: ',' } });
    next.stop();
  });
});

describe.each([
  ['a bound', (minAmount: string) => ({ minAmount })],
  ['a tax rate', (rateText: string) => ({ tax: { kind: 'rate', rateText } as const })],
])('a Restore that fails, the last report with only %s', (_name, typed) => {
  const lastText = (text: string, typedMarks?: typeof DEFAULT_MARKS) =>
    customReportStateJson(
      reportStateOf({ ...typed(text), ...(typedMarks !== undefined && { typedMarks }) }),
    );
  const OLD = lastText('50,00');
  const STAMPED = lastText('50,00', { thousands: '.', decimal: ',' });
  const NEWER = lastText('70,00', { thousands: '.', decimal: ',' });

  const last = () => getDevicePreference(database.client, 'customReportLast');
  const keepLast = (text: string) =>
    database.tracker.write(saveKeys.preference('customReportLast'), [
      setDevicePreferenceStatement('customReportLast', text),
    ]);

  /** A Device in 1.234,56 with an unsaved report without marks, and a Backup in 1,234.56. */
  async function backupBefore(): Promise<string> {
    const file = JSON.stringify(await buildBackupSnapshot(database.client, { exportedAt: 5 }));
    await change(DOT_COMMA);
    await client.transaction([
      { sql: "DELETE FROM synced_settings WHERE key = 'olderTypedMarks'" },
    ]);
    await keepLast(OLD);
    return file;
  }

  /** A failed Restore is not kept: nothing waits, and a flush that could store it changes nothing. */
  async function expectNothingKept(lift: () => Promise<void>, deviceRows: unknown): Promise<void> {
    expect(database.tracker.getState().unsavedCount).toBe(0);
    await lift();
    expect(await database.tracker.flush()).toBe(true);
    expect(await formatRows()).toEqual(deviceRows);
    expect(await last()).toBe(OLD);
  }

  it('half-way leaves the format and the last report; a second Restore changes both', async () => {
    const rawText = await backupBefore();
    const deviceRows = await formatRows();
    const lift = await refuseWrites('device_preferences', "NEW.key = 'customReportLast'");
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(false);
    expect((await marks()).today).toEqual({ thousands: '.', decimal: ',' });
    expect(await last()).toBe(OLD);

    await expectNothingKept(lift, deviceRows);
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    expect((await marks()).today).toEqual(DEFAULT_MARKS);
    expect(await last()).toBe(STAMPED);
  });

  it.each([
    ['the older marks', 'synced_settings', "NEW.key = 'olderTypedMarks'"],
    ['the last report', 'device_preferences', "NEW.key = 'customReportLast'"],
  ])('cut off at %s, a Device with older marks keeps all or gets all', async (_at, table, when) => {
    // The file: in 1'234.56, with older marks of its own.
    await change(APOSTROPHE);
    const fileRows = await formatRows();
    const rawText = JSON.stringify(await buildBackupSnapshot(database.client, { exportedAt: 5 }));
    // The Device: 50,00 typed in 1.234,56, then changed to 1,234.56.
    await client.transaction([
      { sql: "DELETE FROM synced_settings WHERE key = 'olderTypedMarks'" },
      ...setFormattingSettingsStatements(DOT_COMMA, utcMillis(1)).slice(1),
    ]);
    await keepLast(OLD);
    await change({ customNumberFormat: false }, 2000);
    const deviceRows = await formatRows();
    expect(await marks()).toEqual({
      today: DEFAULT_MARKS,
      older: { thousands: '.', decimal: ',' },
    });

    const lift = await refuseWrites(table, when);
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(false);
    expect(await formatRows()).toEqual(deviceRows);
    expect(await last()).toBe(OLD);

    await expectNothingKept(lift, deviceRows);
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    expect(await formatRows()).toEqual(fileRows);
    expect(await marks()).toEqual({
      today: { thousands: "'", decimal: '.' },
      older: DEFAULT_MARKS,
    });
    expect(await last()).toBe(STAMPED);
  });

  it.each(['nothing stored', 'answer lost'] as const)(
    'with %s, ends the same after a second Restore',
    async (stored) => {
      const rawText = await backupBefore();
      failNextSave(stored);
      expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(false);
      expect(await last()).toBe(stored === 'answer lost' ? STAMPED : OLD);
      expect(database.tracker.getState().unsavedCount).toBe(0);

      expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
      expect(await last()).toBe(STAMPED);
      expect((await marks()).today).toEqual(DEFAULT_MARKS);
    },
  );

  it('never puts the old report back over one changed between its read and its write', async () => {
    const rawText = await backupBefore();
    const transaction = client.transaction.bind(client);
    client.transaction = async (statements) => {
      client.transaction = transaction;
      await transaction([setDevicePreferenceStatement('customReportLast', NEWER)]);
      return transaction(statements);
    };

    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    expect((await marks()).today).toEqual(DEFAULT_MARKS);
    expect(await last()).toBe(NEWER);
  });

  it('never puts the old report back over one that was still waiting', async () => {
    const rawText = await backupBefore();
    failNextSave('nothing stored');
    await keepLast(NEWER);
    expect(await last()).toBe(OLD);

    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    expect(await last()).toBe(NEWER);
  });
});
