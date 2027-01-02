import type { EntryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { listAttachments } from '../repositories/attachments-repository';
import { getEntry } from '../repositories/entries-repository';
import { expectEntry, restore } from './attachments-way-back-check';
import { type App, type Deleted, OTHER_ENTRY, type Way, WAYS } from './attachments-way-back-setup';
import { attachmentRows } from './helpers/attachments';

const BACK: readonly [string, (app: App, deleted: Deleted) => Promise<unknown>][] = [
  ['Undo', (_, deleted) => deleted.undo()],
  ['Restore from Recently Deleted', restore],
];

const listed = (app: App, way: Way) =>
  Promise.all(
    way.entries.map(({ id, transferGroup }) =>
      listAttachments(app.client, { entryId: id as EntryId, transferGroup }),
    ),
  );

describe.each(BACK)('a delete taken back by %s brings the Attachments back', (_, back) => {
  it.each(WAYS)('for $way', async (way) => {
    const app = await way.open();
    for (const entry of way.entries) await expectEntry(app, entry);
    const before = await listed(app, way);
    const rows = await attachmentRows(app.client);
    const other = await getEntry(app.client, OTHER_ENTRY.id as EntryId);

    const deleted = await way.remove(app);

    for (const { id } of way.entries) {
      expect(await getEntry(app.client, id as EntryId)).toBeNull();
    }
    expect(await attachmentRows(app.client)).toEqual(rows);
    await expectEntry(app, OTHER_ENTRY);

    await back(app, deleted);

    for (const entry of way.entries) await expectEntry(app, entry);
    expect(await listed(app, way)).toEqual(before);
    expect(await attachmentRows(app.client)).toEqual(rows);
    await expectEntry(app, OTHER_ENTRY);
    expect(await getEntry(app.client, OTHER_ENTRY.id as EntryId)).toEqual(other);
  });
});
