/** A Device with money and receipts on it, and the Backup files the tests restore. */
import {
  type AccountId,
  type BackupData,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
  type UtcMillis,
} from '@/domain';
import { seedSaved } from '@/test/seed-saved';

import type { DbClient } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry, openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { attachmentRows, entryRows, storedAttachment } from './helpers/attachments';
import { sealed } from './snapshot-backup-restore-setup';

export const write = (db: Database, statements: Parameters<Database['tracker']['write']>[1]) =>
  seedSaved(db.tracker.write(saveKeys.backupRestore, statements));

export const held = async (db: Database) => {
  // The helpers only query; the app's client is typed read-only.
  const client = db.client as DbClient;
  return { entries: await entryRows(client), attachments: await attachmentRows(client) };
};

/** Cash (first run) and Savings; an expense, a Transfer, and a receipt whose Entry is gone. */
export async function deviceWithReceipts(): Promise<Database> {
  const db = await openBinDatabase();
  const savings = 'savings' as AccountId;
  const shop = binEntry('e-shop', {
    amount: 4321 as MinorUnits,
    occurredOn: '2026-11-03' as CivilDate,
  });
  const halves = testTransfer('tg', DEFAULT_ACCOUNT_ID, savings, {
    amount: 25_000 as MinorUnits,
    occurredOn: '2026-11-04' as CivilDate,
  });
  await write(db, [
    accountStatement(testAccount({ id: savings, name: 'Savings' })),
    createEntryStatement(shop),
    ...halves.map(createEntryStatement),
    storedAttachment({
      id: 'at-shop',
      entryId: 'e-shop' as EntryId,
      fileName: 'He said "2,50", then\r\nleft 🧾👍.jpg',
      size: 10_737_418_240,
    }),
    storedAttachment({ id: 'at-out', entryId: 'tg-out' as EntryId, fileName: "it's.pdf" }),
    storedAttachment({ id: 'at-in', entryId: 'tg-in' as EntryId, driveFileId: 'drive_FILE-02' }),
    storedAttachment({ id: 'at-hidden', entryId: 'gone' as EntryId, createdAt: 5 as UtcMillis }),
  ]);
  return db;
}

/** A Device that holds one other Entry with its receipt. */
export async function otherDevice(): Promise<Database> {
  const db = await openBinDatabase();
  await write(db, [
    createEntryStatement(binEntry('e-old', { amount: 900 as MinorUnits })),
    storedAttachment({ id: 'at-old', entryId: 'e-old' as EntryId }),
  ]);
  return db;
}

export const backupText = async (db: Database) =>
  JSON.stringify(await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 }));

/** The Device's Backup with its data changed, sealed with a matching checksum. */
export async function editedBackup(
  db: Database,
  edit: (data: Record<string, unknown>) => void,
): Promise<string> {
  const base = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  const data: Record<string, unknown> = { ...base.data };
  edit(data);
  return sealed(db, data as unknown as BackupData);
}
