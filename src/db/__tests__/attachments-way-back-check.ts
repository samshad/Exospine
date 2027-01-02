/** The one check of an Entry and its Attachments, and the Restore from Recently Deleted. */
import type { EntryId } from '@/domain';
import { act } from '@testing-library/react';
import { expect } from 'vitest';

import { listAttachments } from '../repositories/attachments-repository';
import { getEntry } from '../repositories/entries-repository';
import type { App, Deleted, Kept } from './attachments-way-back-setup';

/** The Recently Deleted item ids. */
export const binItems = async (app: App) =>
  (await app.client.query<{ id: string }>('SELECT id FROM recently_deleted ORDER BY id')).map(
    (row) => row.id,
  );

/** Restore from Recently Deleted: the one item, or "Restore all" of a delete with several. */
export async function restore(app: App, { groupId }: Deleted) {
  const [itemId, ...more] = await binItems(app);
  if (itemId === undefined) throw new Error('Recently Deleted is empty');
  if (more.length === 0) {
    return act(() => app.hooks.current.restoreItem.mutateAsync({ itemId }));
  }
  return act(() => app.hooks.current.restoreGroup.mutateAsync(groupId ?? ''));
}

/** The Entry is stored with this money, and shows exactly these Attachments, in this order. */
export async function expectEntry(app: App, entry: Kept) {
  const { shows, transferGroup, ...stored } = entry;
  expect(await getEntry(app.client, entry.id as EntryId)).toMatchObject(stored);
  const listed = await listAttachments(app.client, {
    entryId: entry.id as EntryId,
    transferGroup,
  });
  expect(listed.map((row) => row.id)).toEqual(shows);
  return listed;
}
