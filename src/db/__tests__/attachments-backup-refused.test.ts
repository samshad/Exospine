// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';

import {
  attachmentRow,
  BAD_ATTACHMENT_FIELDS,
  brokenRow,
} from '../../domain/snapshot/__tests__/backup-attachments-rows';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { deviceWithReceipts, editedBackup, held, otherDevice } from './attachments-backup-setup';

describe('a Backup with one wrong field in an Attachment', () => {
  let source: Database;

  beforeAll(async () => {
    source = await deviceWithReceipts();
  });

  it.each(BAD_ATTACHMENT_FIELDS)(
    'is refused, and the Device keeps all it had: %s is %s',
    async (column, _what, value) => {
      const target = await otherDevice();
      const before = await held(target);
      expect(before.attachments.map((row) => row.id)).toEqual(['at-old']);
      expect(before.entries.map((row) => row.amount)).toEqual([900]);
      const rawText = await editedBackup(source, (data) => {
        data.entry_attachments = [brokenRow(column, value)];
      });

      const result = await restoreBackupSnapshot(target, { rawText });

      expect(result.ok ? 'restored' : result.error.code).toBe('invalid-row');
      expect(await held(target)).toEqual(before);
    },
  );

  it('restores the same file when the row is right', async () => {
    const rawText = await editedBackup(source, (data) => {
      data.entry_attachments = [attachmentRow({ entry_id: 'e-shop' })];
    });
    const device = await otherDevice();

    const result = await restoreBackupSnapshot(device, { rawText });

    expect(result).toMatchObject({ ok: true });
    expect((await held(device)).attachments.map((row) => row.id)).toEqual(['at-file']);
  });
});

describe('a Backup with an Attachment whose Entry is not in it', () => {
  const hidden = attachmentRow({ id: 'at-lost', entry_id: 'never-there' });

  it('keeps the row on Restore and repairs nothing', async () => {
    const source = await deviceWithReceipts();
    const rawText = await editedBackup(source, (data) => {
      data.entry_attachments = [hidden];
    });
    const device = await otherDevice();

    const result = await restoreBackupSnapshot(device, { rawText });

    expect(result).toMatchObject({ ok: true, value: { repairedCount: 0 } });
    expect((await held(device)).attachments).toEqual([hidden]);
  });

  it('keeps the row beside a repaired link and counts only that repair', async () => {
    const source = await deviceWithReceipts();
    const rawText = await editedBackup(source, (data) => {
      const entries = data.entries as Record<string, unknown>[];
      data.entries = entries.map((row) =>
        row.id === 'e-shop' ? { ...row, category_id: 'no-such-category' } : row,
      );
      data.entry_attachments = [hidden];
    });
    const device = await otherDevice();

    const result = await restoreBackupSnapshot(device, { rawText });

    expect(result).toMatchObject({ ok: true, value: { repairedCount: 1 } });
    expect((await held(device)).attachments).toEqual([hidden]);
    const shop = (await held(device)).entries.find((row) => row.id === 'e-shop');
    expect(shop).toMatchObject({
      category_id: null,
      amount: 4321,
      account_id: 'default',
      occurred_on: '2026-11-03',
    });
  });
});
