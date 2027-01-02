/**
 * M5.5 build plan §6 with an Entry that changed under the open editor: its Account was closed, or
 * it was deleted, with a finished photo.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type Entry, type EntryId, type MinorUnits, utcMillis } from '@/domain';

import { useRecentlyDeleted } from '../hooks/use-recently-deleted';
import { useRestoreItem } from '../hooks/use-restore-writes';
import type { AttachmentChange } from '../hooks/with-attachments';
import { getEntry } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { createEntryStatement } from '../repositories/entries-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  SAVINGS,
  trashed,
} from './helpers/attachment-saves-rows';
import { deleteSaved, FATES } from './helpers/attachment-saves-s4';
import { storedAttachment } from './helpers/attachments';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const CLOSED = 'The attachment was not added, because its account is closed.';
const DELETED = 'The attachment was not added, because the entry was deleted.';

const OLD_RECEIPT = storedAttachment({
  id: 'at-old',
  entryId: 'e1' as EntryId,
  driveFileId: 'drive-file-old',
  fileName: 'old.pdf',
});

const stored = async (app: Saves) => {
  const row = await getEntry(app.device.database.client, 'e1' as EntryId);
  return { money: await money(app.device), links: await links(app.device), title: row?.title };
};

/** The save of an editor that was opened on `before`, whatever has happened to the row since. */
const saveAsOpen = (
  app: Saves,
  before: Entry,
  change: Partial<Entry>,
  attachments?: AttachmentChange,
) =>
  app.press(({ save }) =>
    save.mutateAsync({
      entry: { ...before, ...change, updatedAt: utcMillis(Date.now()) },
      learned: null,
      next: [],
      isNew: false,
      fields: Object.keys(change) as unknown as EntryEditFields,
      seen: before.updatedAt,
      ...(attachments && { attachments }),
    }),
  );

const opened = async (app: Saves) => {
  const before = await getEntry(app.device.database.client, 'e1' as EntryId);
  if (!before) throw new Error('no e1');
  return before;
};

describe('the Account was closed while the editor was open, the photo already up', () => {
  it('the edit is saved as typed, without the photo, and it is said once', async () => {
    const app = await openSaves(world, {
      seed: [createEntryStatement(groceries({ accountId: SAVINGS })), OLD_RECEIPT],
    });
    const before = await opened(app);
    const receipt = await app.upload('a.png');
    const closeSavings = FATES.find((one) => one.message === CLOSED)?.meanwhile;
    if (!closeSavings) throw new Error('no way to close the Account');
    await closeSavings(app);

    const error = await saveAsOpen(
      app,
      before,
      { amount: 5000 as MinorUnits, title: 'Food' },
      { add: [receipt], remove: [] },
    );

    expect(error).toBeNull();
    await waitFor(() => {
      expect(app.messages()).toEqual([CLOSED]);
    });
    await app.settled();
    await waitFor(() => {
      expect(trashed(app.drive)).toEqual(['a.png']);
    });
    expect(await stored(app)).toEqual({
      money: ['e1 posted 5000 outflow sav 2026-12-05 -', NEIGHBOUR],
      links: ['e1 old.pdf', NEIGHBOUR_LINK],
      title: 'Food',
    });
    expect(app.messages()).toEqual([CLOSED]);
  });
});

/** $45.00 with a receipt, opened in the editor and then deleted with the app's own delete. */
async function deletedUnderTheEditor() {
  const app = await openSaves(world, {
    seed: [createEntryStatement(groceries()), OLD_RECEIPT],
  });
  const before = await opened(app);
  await deleteSaved(app);
  return { app, before };
}

/** Deleted stays deleted; Restore from Recently Deleted brings back what was there. */
async function restoreFromBin(app: Saves) {
  const { result } = renderHook(() => ({ bin: useRecentlyDeleted(), restore: useRestoreItem() }), {
    wrapper: wrapperFor(app.device.database, app.device.queryClient),
  });
  await waitFor(() => {
    expect(result.current.bin.data).toHaveLength(1);
  });
  const itemId = result.current.bin.data?.[0]?.id ?? '';
  await act(() => result.current.restore.mutateAsync({ itemId }));
}

const GONE = { money: [NEIGHBOUR], links: ['e1 old.pdf', NEIGHBOUR_LINK], title: undefined };

async function expectStillDeletedThenRestored(app: Saves) {
  expect(await money(app.device)).toEqual(GONE.money);
  expect((await links(app.device)).filter((line) => line.includes('a.png'))).toEqual([]);
  expect(await removed(app.device)).toEqual([]);

  await restoreFromBin(app);

  expect(await stored(app)).toEqual({
    money: ['e1 posted 4500 outflow default 2026-12-05 -', NEIGHBOUR],
    links: ['e1 old.pdf', NEIGHBOUR_LINK],
    title: 'Groceries',
  });
  expect(await removed(app.device)).toEqual([]);
}

describe('the Entry was deleted while the editor was open', () => {
  it('a finished photo and a removal: answered as done, said once, the file in the trash', async () => {
    const { app, before } = await deletedUnderTheEditor();
    const receipt = await app.upload('a.png');

    const error = await saveAsOpen(
      app,
      before,
      { amount: 5000 as MinorUnits },
      { add: [receipt], remove: ['at-old'] },
    );

    expect(error).toBeNull();
    await waitFor(() => {
      expect(app.messages()).toEqual([DELETED]);
    });
    await app.settled();
    await waitFor(() => {
      expect(trashed(app.drive)).toEqual(['a.png']);
    });
    await expectStillDeletedThenRestored(app);
    expect(app.messages()).toEqual([DELETED]);
  });
});
