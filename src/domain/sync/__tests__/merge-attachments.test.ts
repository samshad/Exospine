// @vitest-environment node
/** M5.5 facts §2 "Merge" and the Large-deletion Brake, on plain data. */
import { describe, expect, it } from 'vitest';

import type { BackupEntryAttachmentRow } from '../../snapshot/backup-schema';
import { checkBrake } from '../brake';
import { mergeData } from '../merge';
import { deviceFile, namedFile, withData } from './helpers/files';
import { entryRow, markerRow } from './helpers/rows';

const receipt = (over: Partial<BackupEntryAttachmentRow> = {}): BackupEntryAttachmentRow => ({
  id: 'at1',
  entry_id: 'e-1',
  drive_file_id: 'drive-file-0001',
  file_name: 'receipt.jpg',
  media_type: 'image/jpeg',
  size: 2048,
  created_at: 100,
  updated_at: 100,
  ...over,
});

const other = receipt({ id: 'at-other', entry_id: 'e-other' });
const entries = [entryRow({ id: 'e-1' }), entryRow({ id: 'e-other', amount: 777 })];

describe('the newest stamp of an Attachment wins', () => {
  // The older name sorts after the newer one, so only the stamp can pick the newer row.
  const old = withData({ entries, entry_attachments: [receipt({ file_name: 'z.jpg' }), other] });
  const young = withData({
    entries,
    entry_attachments: [receipt({ file_name: 'a.jpg', updated_at: 200 }), other],
  });

  it.each([
    ['comes from the other Device', old, young],
    ['is on this Device', young, old],
  ])('when the newer row %s', (_, local, remote) => {
    const merged = mergeData(local, [deviceFile(remote)], new Set()).data;

    expect(merged.entry_attachments).toHaveLength(2);
    expect(merged.entry_attachments).toContainEqual(
      receipt({ file_name: 'a.jpg', updated_at: 200 }),
    );
    expect(merged.entry_attachments).toContainEqual(other);
    expect(merged.entries).toEqual(expect.arrayContaining(entries));
  });
});

describe('a Delete Marker of an Attachment', () => {
  const local = withData({ entries, entry_attachments: [receipt({ updated_at: 200 }), other] });
  const marked = (at: number) =>
    withData({ delete_markers: [markerRow('entry_attachments', 'at1', at)] });

  it.each([
    ['at the stamp of the row', 200],
    ['above the stamp', 201],
  ])('%s removes the row and nothing else', (_, at) => {
    const plan = mergeData(local, [deviceFile(marked(at))], new Set());

    expect(plan.data.entry_attachments).toEqual([other]);
    expect(plan.deletes.entry_attachments).toEqual(['at1']);
    expect(plan.data.entries).toEqual(expect.arrayContaining(entries));
    expect(plan.data.entries).toHaveLength(2);
  });

  it('below the stamp leaves the row', () => {
    const plan = mergeData(local, [deviceFile(marked(199))], new Set());

    expect(plan.data.entry_attachments).toHaveLength(2);
    expect(plan.data.entry_attachments).toContainEqual(receipt({ updated_at: 200 }));
  });
});

describe('an Attachment without its Entry', () => {
  it('is kept, whether this Device or the other one has it', () => {
    const mine = receipt({ id: 'at-mine', entry_id: 'gone-1' });
    const theirs = receipt({ id: 'at-theirs', entry_id: 'gone-2' });

    const merged = mergeData(
      withData({ entry_attachments: [mine] }),
      [deviceFile(withData({ entry_attachments: [theirs] }))],
      new Set(),
    ).data;

    expect(merged.entry_attachments).toHaveLength(2);
    expect(merged.entry_attachments).toContainEqual(mine);
    expect(merged.entry_attachments).toContainEqual(theirs);
  });
});

describe('the Large-deletion Brake and Attachments', () => {
  const live = Array.from({ length: 49 }, (_, i) => entryRow({ id: `e-${String(i)}` }));
  const receipts = Array.from({ length: 100 }, (_, i) =>
    receipt({ id: `at-${String(i)}`, entry_id: `e-${String(i % 49)}` }),
  );
  const brakeFor = (goneEntries: number, goneReceipts: number) => {
    const local = withData({ entries: live, entry_attachments: receipts });
    const file = namedFile(
      'Phone',
      withData({
        delete_markers: [
          ...live.slice(0, goneEntries).map((row) => markerRow('entries', row.id, 200)),
          ...receipts
            .slice(0, goneReceipts)
            .map((row) => markerRow('entry_attachments', row.id, 200)),
        ],
      }),
    );
    return checkBrake(local, mergeData(local, [file], new Set()), [file]);
  };

  it('does not stop when only Attachments are removed, however many', () => {
    expect(brakeFor(0, 100)).toBeNull();
  });

  it('counts the removed Entries alone, as a share of the items without Attachments', () => {
    // 5 of 49 Entries is over 10%; 5 of 149 rows would not be.
    expect(brakeFor(5, 30)).toEqual({ count: 5, device: 'Phone' });
  });
});
