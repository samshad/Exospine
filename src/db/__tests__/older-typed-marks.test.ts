// @vitest-environment node
import { seedSaved } from '@/test/seed-saved';
import {
  type AccountId,
  customReportStateJson,
  DEFAULT_MARKS,
  olderTypedMarksOf,
  parseCustomReportStateText,
  utcMillis,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import {
  getFormattingSettings,
  setFormattingSettingsStatements,
} from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { migrate } from '../schema/migrate';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { reportStateOf, seededFilters, seedReportsWith } from '../testing/saved-report-fixture';

let client: DbClient;

beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
});
afterEach(async () => {
  await client.close();
});

const DOT_COMMA = { customNumberFormat: true, thousandsSeparator: '.', decimalSeparator: ',' };
const SPACE_COMMA = { customNumberFormat: true, thousandsSeparator: ' ', decimalSeparator: ',' };

const change = (patch: Parameters<typeof setFormattingSettingsStatements>[0], at = 1000) =>
  client.transaction(setFormattingSettingsStatements(patch, utcMillis(at)));

/** The stored row of the older marks, as it stands; null when there is none. */
async function pinRow(): Promise<unknown> {
  const rows = await client.query<{ value: string; updated_at: number }>(
    "SELECT value, updated_at FROM synced_settings WHERE key = 'olderTypedMarks'",
  );
  const row = rows[0];
  return row === undefined ? null : { value: JSON.parse(row.value) as unknown, at: row.updated_at };
}

describe('the marks until the first format change', () => {
  it('the first format change without any format row keeps "nothing was stored"', async () => {
    await change(DOT_COMMA);
    expect(await pinRow()).toEqual({
      value: { customNumberFormat: null, thousandsSeparator: null, decimalSeparator: null },
      at: 1000,
    });
  });

  it('the first format change keeps the marks until then', async () => {
    await client.transaction(
      [
        ['customNumberFormat', 'true'],
        ['thousandsSeparator', '.'],
        ['decimalSeparator', ','],
      ].map((params) => ({
        sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
        params,
      })),
    );
    await change({ customNumberFormat: false });
    expect(await pinRow()).toEqual({
      value: { customNumberFormat: 'true', thousandsSeparator: '.', decimalSeparator: ',' },
      at: 1000,
    });
  });

  it('a second one leaves them', async () => {
    await change(DOT_COMMA);
    const first = await pinRow();
    expect(first).not.toBeNull();
    await change(SPACE_COMMA, 2000);
    expect(await pinRow()).toEqual(first);
  });

  it.each([{ customNumberFormat: true }, { thousandsSeparator: ' ' }, { decimalSeparator: "'" }])(
    'a change of %o alone keeps them too',
    async (patch) => {
      await change(patch);
      expect(await pinRow()).not.toBeNull();
    },
  );

  it('changing Short numbers stores no marks', async () => {
    await change({ shortNumbers: 'compact' });
    expect(await pinRow()).toBeNull();
  });

  it('reads them back, and the marks of today while there are none', async () => {
    expect(olderTypedMarksOf(await getFormattingSettings(client))).toEqual(DEFAULT_MARKS);
    await change(DOT_COMMA);
    await change(SPACE_COMMA);
    expect(olderTypedMarksOf(await getFormattingSettings(client))).toEqual(DEFAULT_MARKS);
  });

  it('a row kept before any format was stored is not missing', async () => {
    await change(DOT_COMMA);
    expect(await pinRow()).toMatchObject({ value: { customNumberFormat: null } });
    expect((await getFormattingSettings(client)).olderTypedMarks).toEqual(DEFAULT_MARKS);
  });

  it.each([
    '',
    'x',
    'null',
    'true',
    '[]',
    '{}',
    '{"thousandsSeparator":".","decimalSeparator":","}',
    '{"customNumberFormat":true,"thousandsSeparator":".","decimalSeparator":","}',
  ])('reads a pin of "%s" as missing', async (value) => {
    await change(DOT_COMMA);
    await client.transaction([
      {
        sql: "UPDATE synced_settings SET value = ? WHERE key = 'olderTypedMarks'",
        params: [value],
      },
    ]);
    const settings = await getFormattingSettings(client);
    expect(settings.olderTypedMarks).toBeUndefined();
    expect(olderTypedMarksOf(settings)).toEqual({ thousands: '.', decimal: ',' });
  });
});

describe('Restore', () => {
  /** A device in 1.234,56 with an unsaved report, and a Backup from before the format changes. */
  async function deviceAndFile(last: string) {
    const database = await openBinDatabase();
    const file = JSON.stringify(await buildBackupSnapshot(database.client, { exportedAt: 5 }));
    await seedSaved(
      database.tracker.write(saveKeys.bulk('seed'), [
        ...[
          ['customNumberFormat', 'true'],
          ['thousandsSeparator', '.'],
          ['decimalSeparator', ','],
        ].map((params) => ({
          sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
          params,
        })),
        setDevicePreferenceStatement('customReportLast', last),
      ]),
    );
    return { database, file };
  }

  it.each([
    ['amount', { minAmount: '50,00' }],
    ['tax rate', { tax: { kind: 'rate', rateText: '7,5' } as const }],
  ])('keeps the %s of the last unsaved report', async (_name, typed) => {
    const { database, file } = await deviceAndFile(customReportStateJson(reportStateOf(typed)));
    const result = await restoreBackupSnapshot(database, { rawText: file });
    expect(result.ok).toBe(true);
    const settings = await getFormattingSettings(database.client);
    expect(settings.customNumberFormat).toBe(false);
    const last = parseCustomReportStateText(
      await getDevicePreference(database.client, 'customReportLast'),
    );
    expect(last?.filter).toMatchObject({
      ...typed,
      typedMarks: { thousands: '.', decimal: ',' },
    });
  });

  it('leaves a last report without a bound as it is', async () => {
    const blank = customReportStateJson(reportStateOf({ search: 'rent' }));
    const { database, file } = await deviceAndFile(blank);
    await restoreBackupSnapshot(database, { rawText: file });
    expect(await getDevicePreference(database.client, 'customReportLast')).toBe(blank);
  });
});

describe('merge, delete and put back', () => {
  it('keep the marks', async () => {
    const database = await openBinDatabase();
    const typedMarks = { thousands: '.', decimal: ',' };
    const source = testAccount({ id: 'src' as AccountId, name: 'Old' });
    const target = testAccount({ id: 'tgt' as AccountId, name: 'New' });
    const write = (statements: Statement[]) =>
      database.tracker.write(saveKeys.bulk('seed'), statements);
    await write([accountStatement(source), accountStatement(target)]);
    await seedReportsWith(write, { accountIds: [source.id], minAmount: '50,00', typedMarks });
    await write(await mergeAccountStatements(database.client, source, target, utcMillis(4000)));
    const held = await seededFilters(database.client);
    for (const filter of [held.live, held.bin, held.last]) {
      expect(filter).toMatchObject({ accountIds: ['tgt'], minAmount: '50,00', typedMarks });
    }
  });
});
