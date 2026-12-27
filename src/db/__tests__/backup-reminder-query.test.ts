// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getBackupReminderFacts } from '../repositories/backup-reminder-query';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

describe('getBackupReminderFacts', () => {
  it('reads nulls on an empty ledger', async () => {
    client = await openLedger([]);
    await client.transaction([{ sql: 'DELETE FROM categories', params: [] }]);
    expect(await getBackupReminderFacts(client)).toEqual({
      lastBackupAt: null,
      firstEntryAt: null,
      newestChangeAt: null,
      snoozedUntil: null,
    });
  });

  it('reads both preferences, the first Entry and the newest change across the Backup tables, deletes included', async () => {
    client = await openLedger([made('e1', '2026-12-01'), made('e2', '2026-12-02')]);
    await client.transaction([
      {
        sql: 'UPDATE entries SET created_at = 5000, updated_at = 6000 WHERE id = ?',
        params: ['e1'],
      },
      {
        sql: 'UPDATE entries SET created_at = 3000, updated_at = 7000 WHERE id = ?',
        params: ['e2'],
      },
      {
        sql: `INSERT INTO device_preferences (key, value) VALUES ('lastBackupAt', '4000'), ('backupReminderSnoozedUntil', '9000')`,
        params: [],
      },
    ]);
    expect(await getBackupReminderFacts(client)).toMatchObject({
      lastBackupAt: 4000,
      snoozedUntil: 9000,
      firstEntryAt: 3000,
      newestChangeAt: 7000,
    });
    await client.transaction([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at) VALUES ('m1', 'entries', 'gone', 8500, 8500, 8500)`,
        params: [],
      },
    ]);
    expect((await getBackupReminderFacts(client)).newestChangeAt).toBe(8500);
  });

  it('reads a preference that is not a whole number as null', async () => {
    client = await openLedger([]);
    await client.transaction([
      {
        sql: `INSERT INTO device_preferences (key, value) VALUES ('lastBackupAt', 'abc')`,
        params: [],
      },
    ]);
    expect((await getBackupReminderFacts(client)).lastBackupAt).toBeNull();
  });
});
