// @vitest-environment node
import { expect, it } from 'vitest';

import { attachmentRow } from '../../domain/snapshot/__tests__/backup-attachments-rows';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { deviceWithReceipts, editedBackup, held, otherDevice } from './attachments-backup-setup';

/** A wrong receipt never costs a person the Restore of their Entries (Boss Man, 2027-01-02). */
it.each([
  ['a Drive id of 9 characters', { drive_file_id: 'a'.repeat(9) }],
  ['a Drive id of 129 characters', { drive_file_id: 'a'.repeat(129) }],
  ['a Drive id with a space', { drive_file_id: 'drive file 0001' }],
  ['a Drive id with a slash', { drive_file_id: 'drive/file/0001' }],
  ['a file name of 256 characters', { file_name: 'n'.repeat(256) }],
  ['a media type of 128 characters', { media_type: 'm'.repeat(128) }],
  ['a size below zero', { size: -1 }],
  ['a size over 10 GiB', { size: 10_737_418_241 }],
])('a Backup with %s in one receipt still restores every Entry', async (_what, wrong) => {
  const source = await deviceWithReceipts();
  const rawText = await editedBackup(source, (data) => {
    data.entry_attachments = [attachmentRow({ entry_id: 'e-shop', ...wrong })];
  });
  const device = await otherDevice();

  const result = await restoreBackupSnapshot(device, { rawText });

  expect(result).toMatchObject({ ok: true });
  const { entries } = await held(device);
  expect(
    entries.map((row) => [row.id, row.amount, row.account_id, row.occurred_on, row.direction]),
  ).toEqual([
    ['e-shop', 4321, 'default', '2026-11-03', 'outflow'],
    ['tg-in', 25_000, 'savings', '2026-11-04', 'inflow'],
    ['tg-out', 25_000, 'default', '2026-11-04', 'outflow'],
  ]);
  expect(entries).toEqual((await held(source)).entries);
});
