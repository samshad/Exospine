// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import {
  backupText,
  deviceWithReceipts,
  editedBackup,
  held,
  otherDevice,
} from './attachments-backup-setup';
import { openReadyDatabase } from './snapshot-backup-restore-setup';

const money = (rows: readonly Record<string, unknown>[]) =>
  rows.map((row) => [row.id, row.amount, row.account_id, row.occurred_on]);

const FILE_MONEY = [
  ['e-shop', 4321, 'default', '2026-11-03'],
  ['tg-in', 25_000, 'savings', '2026-11-04'],
  ['tg-out', 25_000, 'default', '2026-11-04'],
];

const FILE_RECEIPTS = [
  ['at-hidden', 'gone', 'receipt.jpg', 2048],
  ['at-in', 'tg-in', 'receipt.jpg', 2048],
  ['at-out', 'tg-out', "it's.pdf", 2048],
  ['at-shop', 'e-shop', 'He said "2,50", then\r\nleft 🧾👍.jpg', 10_737_418_240],
];

const receipts = (rows: readonly Record<string, unknown>[]) =>
  rows.map((row) => [row.id, row.entry_id, row.file_name, row.size]);

describe('Backup and Restore of Attachments', () => {
  it('puts every column of every Attachment and Entry into an empty database', async () => {
    const source = await deviceWithReceipts();
    const before = await held(source);
    const target = await openReadyDatabase();

    const result = await restoreBackupSnapshot(target, { rawText: await backupText(source) });

    expect(result).toMatchObject({ ok: true, value: { repairedCount: 0 } });
    const after = await held(target);
    expect(after).toEqual(before);
    expect(money(after.entries)).toEqual(FILE_MONEY);
    expect(receipts(after.attachments)).toEqual(FILE_RECEIPTS);
    expect(after.attachments[1]?.drive_file_id).toBe('drive_FILE-02');
  });

  it('leaves only the Entries and Attachments of the file on a Device that had others', async () => {
    const source = await deviceWithReceipts();
    const target = await otherDevice();

    const result = await restoreBackupSnapshot(target, { rawText: await backupText(source) });

    expect(result).toMatchObject({ ok: true });
    const after = await held(target);
    expect(money(after.entries)).toEqual(FILE_MONEY);
    expect(receipts(after.attachments)).toEqual(FILE_RECEIPTS);
  });

  it('removes the old Attachments for a file that has no list of them', async () => {
    const source = await deviceWithReceipts();
    const rawText = await editedBackup(source, (data) => delete data.entry_attachments);
    const target = await otherDevice();

    const result = await restoreBackupSnapshot(target, { rawText });

    expect(result).toMatchObject({ ok: true, value: { repairedCount: 0 } });
    const after = await held(target);
    expect(after.attachments).toEqual([]);
    expect(money(after.entries)).toEqual(FILE_MONEY);
  });
});
