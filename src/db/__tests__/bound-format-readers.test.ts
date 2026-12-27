// @vitest-environment node
import {
  boundsInMarks,
  customReportStateJson,
  olderTypedMarksOf,
  parseCustomReportStateText,
  resolveNumberMarks,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { ReadClient } from '../client/db-client';
import { getBinItem } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { getSavedReport } from '../repositories/saved-reports-repository';
import {
  getFormattingSettings,
  setFormattingSettingsStatements,
} from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { computeBackupChecksum } from '../snapshot/export-snapshot';
import { parseAndVerifyBackup, restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { reportStateOf, seedReportsWith } from '../testing/saved-report-fixture';

interface Sample {
  checksum: string;
  migrations: string[];
  data: Record<string, Record<string, unknown>[]>;
}
type State = { version: number; filter: Record<string, unknown> } & Record<string, unknown>;

const SAMPLE = join(__dirname, 'fixtures', 'format-1', '0.1.24', 'backup.json');
const DOT_COMMA = { customNumberFormat: true, thousandsSeparator: '.', decimalSeparator: ',' };
const APOSTROPHE = { customNumberFormat: true, thousandsSeparator: "'", decimalSeparator: '.' };

/** The 0.1.24 Backup after `change`, with its checksum made right. */
async function backupWith(change: (file: Sample) => void): Promise<string> {
  const file = JSON.parse(readFileSync(SAMPLE, 'utf8')) as Sample;
  change(file);
  file.checksum = await computeBackupChecksum(file.data);
  return JSON.stringify(file);
}

/** Changes the state of the first Saved Report in the file; returns the id of that report. */
function changeReport(file: Sample, change: (state: State) => void): string {
  const row = file.data.saved_reports?.[0];
  if (row === undefined) throw new Error('the sample holds no Saved Report');
  const state = JSON.parse(String(row.filter)) as State;
  change(state);
  row.filter = JSON.stringify(state);
  return String(row.id);
}

/** What the reader makes of a Backup whose first Saved Report was changed. */
async function read(change: (state: State) => void) {
  const result = await parseAndVerifyBackup(
    await backupWith((file) => {
      changeReport(file, change);
    }),
  );
  return result.ok
    ? { kept: String(result.value.data.saved_reports[0]?.filter) }
    : { refused: result.error };
}

const changeFormat = (database: Database, patch: typeof DOT_COMMA) =>
  database.tracker.write(
    saveKeys.formatting(Object.keys(patch)),
    setFormattingSettingsStatements(patch, utcMillis(9000)),
  );

/** A stored Saved Report's tax rate, else its Minimum, written in the marks of today. */
async function typedToday(client: ReadClient, id: string): Promise<string | undefined> {
  const report = await getSavedReport(client, id as SavedReportId);
  const settings = await getFormattingSettings(client);
  if (report === null) return undefined;
  const { tax, minAmount } = boundsInMarks(
    report.state.filter,
    resolveNumberMarks(settings),
    olderTypedMarksOf(settings),
  );
  return tax.kind === 'rate' ? tax.rateText : minAmount;
}

const rateOf = (rateText: string) => ({ tax: { kind: 'rate', rateText } as const });

describe('a Backup with a typed bound', () => {
  it('opens and keeps the text', async () => {
    const out = await read((state) => {
      state.filter.minAmount = '50,00';
    });
    expect(out.kept).toContain('"minAmount":"50,00"');
  });

  it('keeps `typedMarks`; another unknown field is dropped once the report is read', async () => {
    const typedMarks = { thousands: '.', decimal: ',' };
    const out = await read((state) => {
      Object.assign(state.filter, { minAmount: '50,00', typedMarks, laterField: 'x' });
    });
    expect(out.kept).toContain('laterField');
    const filter = parseCustomReportStateText(out.kept ?? '')?.filter;
    expect(filter?.typedMarks).toEqual(typedMarks);
    expect(filter).not.toHaveProperty('laterField');
  });

  it.each<[string, (state: State) => void]>([
    [
      'version 2 of the report',
      (state) => {
        state.version = 2;
      },
    ],
    [
      'a bound that is not text',
      (state) => {
        state.filter.minAmount = { text: '50.00' };
      },
    ],
  ])('%s refuses the whole Backup', async (_name, change) => {
    expect((await read(change)).refused).toEqual({
      code: 'invalid-row',
      message: 'Invalid row in "saved_reports"',
    });
  });

  it('an unknown migration refuses the Backup as made by a newer version', async () => {
    const result = await parseAndVerifyBackup(
      await backupWith((file) => {
        file.migrations.push('9999-later');
      }),
    );
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'unsupported-version',
        message: 'backup was created by a newer version of Exospine',
      },
    });
  });

  it.each([
    { typed: { minAmount: '1.234,50', tax: { kind: 'any' } }, own: '1.234,50', now: "1'234.50" },
    { typed: { minAmount: '', maxAmount: '', ...rateOf('7,5') }, own: '7,5', now: '7.5' },
  ])('restored under another format, an old $own reads in its own', async ({ typed, own, now }) => {
    let id = '';
    const rawText = await backupWith((file) => {
      id = changeReport(file, (state) => {
        Object.assign(state.filter, typed);
      });
      file.data.synced_settings = [
        ...(file.data.synced_settings ?? []).filter((row) => !(String(row.key) in DOT_COMMA)),
        ...Object.entries(DOT_COMMA).map(([key, value]) => ({
          key,
          value: String(value),
          updated_at: 1,
        })),
      ];
    });
    const database = await openBinDatabase();
    // This Device holds older marks of its own (1,234.56); the file must not be read in them.
    await changeFormat(database, APOSTROPHE);
    expect(await restoreBackupSnapshot(database, { rawText })).toMatchObject({ ok: true });
    expect(await typedToday(database.client, id)).toBe(own);

    await changeFormat(database, APOSTROPHE);
    expect(await typedToday(database.client, id)).toBe(now);
  });
});

describe('a Saved Report put back from Recently Deleted', () => {
  const typedMarks = { thousands: '.', decimal: ',' };

  it.each([
    // The rows of a person whose format is older than this version, so without older marks.
    ['a bound without marks', { minAmount: '1.234,50' }, 1, '1,234.50'],
    ['a rate without marks', rateOf('7,5'), 1, '7.5'],
    // The older marks are 1,234.56 here: read with them, the text would stay as it is.
    ['a bound with marks', { minAmount: '1.234,50', typedMarks }, 0, '1,234.50'],
    ['a rate with marks', { ...rateOf('7,5'), typedMarks }, 0, '7.5'],
  ])('keeps %s when the format changed', async (_name, filter, skippedStatements, now) => {
    const database = await openBinDatabase();
    const write = (statements: Parameters<Database['tracker']['write']>[1]) =>
      database.tracker.write(saveKeys.bulk('test'), statements);
    await write(setFormattingSettingsStatements(DOT_COMMA, utcMillis(1)).slice(skippedStatements));
    await seedReportsWith(write, filter);
    await changeFormat(database, { ...DOT_COMMA, customNumberFormat: false });

    const item = await getBinItem(database.client, 'g-bin:bin');
    if (item === null) throw new Error('nothing to put back');
    await write(restoreStatements(item, utcMillis(9200)));

    const report = await getSavedReport(database.client, 'bin' as SavedReportId);
    expect(report && customReportStateJson(report.state)).toBe(
      customReportStateJson(reportStateOf(filter)),
    );
    expect(await typedToday(database.client, 'bin')).toBe(now);
  });
});
