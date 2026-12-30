// @vitest-environment node
import type { SqlValue } from '@/db';
import {
  OTHER_TAB_TEXT,
  RESTORE_FAILED_TEXT,
  RESTORE_SAFETY_BACKUP_TEXT,
} from '@/shared/lib/restore-clear-texts';
import { describe, expect, it } from 'vitest';

import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { type RestoreBackupInput, restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

/** A database on which the read naming `word` fails, once `control.word` is set. */
async function setup() {
  const control: { word: string | null; before: () => void } = {
    word: null,
    before: () => undefined,
  };
  let writes = 0;
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => {
      const real = await createMemoryClient();
      return {
        ...real,
        query: <Row extends Record<string, SqlValue>>(
          sql: string,
          params: readonly SqlValue[] = [],
        ) => {
          const { word } = control;
          if (word !== null && (sql.includes(word) || params.includes(word))) {
            control.before();
            return Promise.reject(new Error('The database worker failed.'));
          }
          return real.query<Row>(sql, params);
        },
        transaction: (statements) => {
          writes += 1;
          return real.transaction(statements);
        },
      };
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  const db = result.database;
  const rawText = JSON.stringify(await buildBackupSnapshot(db.client));
  const restore = (
    download: Pick<RestoreBackupInput, 'downloadSafetyBackup'> = {
      downloadSafetyBackup: () => undefined,
    },
  ) => restoreBackupSnapshot(db, { rawText, safetyBackup: true, ...download });
  return { db, control, restore, writes: () => writes };
}

const READS = [
  { name: 'the look for an Entry', word: 'FROM entries) AS found' },
  { name: 'the look for a Tax Filing', word: 'FROM tax_filings) AS found' },
  { name: 'the Primary Account', word: 'primaryAccountId' },
  { name: 'the unsaved report', word: 'customReportLast' },
];

describe('a Restore whose read before the write fails (#688)', () => {
  it.each(READS)('says nothing was changed when $name cannot be read', async ({ word }) => {
    const { control, restore, writes } = await setup();
    const before = writes();
    control.word = word;

    await expect(restore()).resolves.toEqual({
      ok: false,
      error: { code: 'storage', message: RESTORE_FAILED_TEXT },
    });
    expect(writes()).toBe(before);
  });

  it.each(READS)('says another tab when this one is stopped, reading $name', async ({ word }) => {
    const { db, control, restore } = await setup();
    control.word = word;
    control.before = () => {
      db.tracker.stop();
    };

    await expect(restore()).resolves.toEqual({
      ok: false,
      error: { code: 'storage', message: 'Not saved: Exospine is now open in another tab.' },
    });
  });
});

const refused = (message: string) => ({
  ok: false,
  error: { code: 'safety-backup-failed', message },
});

/** A Device that holds data, so a Restore takes the Safety Backup first. */
async function setupWithData() {
  const app = await setup();
  await app.db.tracker.write(saveKeys.backupRestore, [taxFilingStatement(testTaxFiling('q3'))]);
  return app;
}

type App = Awaited<ReturnType<typeof setup>>;

const refusingDownload = () => {
  throw new Error('Download blocked');
};

/** Each way the Safety Backup cannot be made; `stop` stops the tab while it fails. */
const SAFETY_FAILURES = [
  {
    name: 'a read of the export fails',
    arrange: ({ control }: App, stop: () => void) => {
      control.word = 'FROM saved_titles';
      control.before = stop;
      return undefined;
    },
  },
  {
    name: 'the download throws',
    arrange: (_: App, stop: () => void) => ({
      downloadSafetyBackup: () => {
        stop();
        refusingDownload();
      },
    }),
  },
];

describe('a Restore whose Safety Backup cannot be made (#688)', () => {
  it.each(SAFETY_FAILURES)('says nothing was changed when $name', async ({ arrange }) => {
    const app = await setupWithData();
    const before = app.writes();
    const download = arrange(app, () => undefined);

    await expect(app.restore(download)).resolves.toEqual(refused(RESTORE_SAFETY_BACKUP_TEXT));
    expect(app.writes()).toBe(before);
  });

  it('says nothing was changed when there is no way to download', async () => {
    const app = await setupWithData();
    const before = app.writes();

    await expect(app.restore({})).resolves.toEqual(refused(RESTORE_SAFETY_BACKUP_TEXT));
    expect(app.writes()).toBe(before);
  });

  it.each(SAFETY_FAILURES)('says another tab when this one is stopped and $name', async (c) => {
    const app = await setupWithData();
    const before = app.writes();
    const download = c.arrange(app, () => {
      app.db.tracker.stop();
    });

    await expect(app.restore(download)).resolves.toEqual(refused(OTHER_TAB_TEXT));
    expect(app.writes()).toBe(before);
  });
});
