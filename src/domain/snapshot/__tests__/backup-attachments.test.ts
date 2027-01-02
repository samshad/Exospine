// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { type BackupData, validateBackupEnvelope } from '../backup-schema';
import { attachmentRow, BAD_ATTACHMENT_FIELDS, brokenRow } from './backup-attachments-rows';
import { backup, entry, expectRepair } from './backup-repair-data';

const read = (data: Record<string, unknown>) =>
  validateBackupEnvelope({
    formatVersion: 1,
    migrations: [],
    exportedAt: 1_700_000_000_000,
    appVersion: '0.1.24',
    checksum: 'a'.repeat(64),
    data,
  });

const fileWith = (rows: BackupData['entry_attachments']): Record<string, unknown> => ({
  ...backup({ entries: [entry('e1')], entry_attachments: rows }),
});

describe('the Attachments in a Backup file', () => {
  it('reads a file without the list as a file with no Attachments', () => {
    const older = fileWith([]);
    delete older.entry_attachments;
    const result = read(older);
    expect(result.ok && result.value.data.entry_attachments).toEqual([]);
    expect(result.ok && result.value.data.entries.map((row) => row.amount)).toEqual([5000]);
  });

  it.each([
    ['the smallest size', { size: 0 }],
    ['10 GiB', { size: 10_737_418_240 }],
    ['a name of 1 character', { file_name: 'a' }],
    ['a name of 255 characters', { file_name: 'n'.repeat(255) }],
    ['a media type of 127 characters', { media_type: 'm'.repeat(127) }],
    ['a Drive id of 10 characters', { drive_file_id: 'Ab_-012345' }],
    ['a Drive id of 128 characters', { drive_file_id: 'a'.repeat(128) }],
  ])('takes %s as it is', (_what, over) => {
    const result = read(fileWith([attachmentRow(over)]));
    expect(result.ok && result.value.data.entry_attachments).toEqual([attachmentRow(over)]);
  });

  it.each(BAD_ATTACHMENT_FIELDS)('refuses a row whose %s is %s', (column, _what, value) => {
    const result = read(fileWith([brokenRow(column, value)]));
    expect(result.ok ? 'accepted' : result.error.code).toBe('invalid-row');
  });

  it('keeps a row whose Entry is not in the file and counts no repair', () => {
    const hidden = attachmentRow({ entry_id: 'gone' });
    expectRepair(backup({ entries: [entry('e1')], entry_attachments: [hidden] }), {}, 0);
  });

  it('keeps that row beside a link that is repaired, and counts only the repair', () => {
    const hidden = attachmentRow({ entry_id: 'gone' });
    const input = backup({
      entries: [entry('e1', { category_id: 'gone' })],
      entry_attachments: [hidden],
    });
    expectRepair(input, { entries: [entry('e1', { category_id: null })] }, 1);
  });
});
