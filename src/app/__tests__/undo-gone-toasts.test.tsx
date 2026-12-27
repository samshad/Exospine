// What the person reads when an Undo brings nothing back because it is gone for good (#738).
import type { Statement } from '@/db';
import { listAllBinItems } from '@/db/repositories/recently-deleted-repository';
import { emptyAllStatements } from '@/db/repositories/recently-deleted-restore';
import { categorySeed, entrySeed, testCategory } from '@/db/testing';
import { type CategoryId, utcMillis } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lunch, NOW } from './helpers/bin-app';
import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const ONE = 'That item is no longer in Recently Deleted.';
const SEVERAL = 'Those items are no longer in Recently Deleted.';
const STILL_THERE = /is in Recently Deleted|are in Recently Deleted/;
const UNCHECKED =
  'Could not check whether this was undone. Look in Recently Deleted before you try again.';
/** SQL only `countCameBack` sends: the check after the write of an Undo. */
const CAME_BACK = 'CROSS JOIN entries e ON e.id = k.value';
const NO_MARKER: Statement = { sql: 'DELETE FROM recently_deleted', params: [] };

type App = Awaited<ReturnType<typeof openKeptApp>>;

/** "Empty now", written ahead of what the Save Tracker kept. */
async function emptyNow(app: App) {
  const items = await listAllBinItems({ query: app.query });
  await app.meanwhile(emptyAllStatements(items, utcMillis(Date.now() + 1)));
}

/** Deletes `ids` from the list, and gives the Undo button of the toast. */
async function deleteEntries(...ids: readonly string[]) {
  const app = await openKeptApp('/entries', entrySeed(ids.map((id) => lunch(id))));
  for (const id of ids) {
    await app.user.click(await screen.findByRole('checkbox', { name: `Select Lunch ${id}` }));
  }
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  return { app, undo: await screen.findByRole('button', { name: 'Undo' }) };
}

async function deleteCategory() {
  const old = testCategory({ id: 'old' as CategoryId, name: 'Old', parentId: null });
  const keep = testCategory({ id: 'keep' as CategoryId, name: 'Keep', parentId: null });
  const app = await openKeptApp('/settings/categories/old', categorySeed([keep, old]));
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  return { app, undo: await screen.findByRole('button', { name: 'Undo' }) };
}

const CASES = [
  ['one Entry', ONE, () => deleteEntries('e1')],
  ['several Entries', SEVERAL, () => deleteEntries('e1', 'e2')],
  ['one Category', ONE, deleteCategory],
] as const;

async function onlyOnce(app: App, text: string) {
  expect(await screen.findByText(text, {}, { timeout: 4000 })).toBeVisible();
  await app.settle();
  expect(screen.getAllByText(text)).toHaveLength(1);
  expect(screen.queryByText(STILL_THERE)).toBeNull();
}

describe.each(CASES)('the Undo of %s', (_, text, deleted) => {
  it('waited for', async () => {
    const { app, undo } = await deleted();
    app.changeBefore(NO_MARKER);
    await app.user.click(undo);
    await onlyOnce(app, text);
  });

  it('kept, then told late', async () => {
    const { app, undo } = await deleted();
    app.refuse();
    await app.user.click(undo);
    await app.settle();
    await emptyNow(app);
    await app.mend();
    await onlyOnce(app, text);
  });

  it('pressed when Recently Deleted was emptied', async () => {
    const { app, undo } = await deleted();
    await emptyNow(app);
    await app.user.click(undo);
    await onlyOnce(app, text);
  });

  it('that storage refuses says nothing about it: the item is there', async () => {
    const { app, undo } = await deleted();
    app.refuse();
    await app.user.click(undo);
    await app.settle();
    expect(screen.queryByText(text)).toBeNull();
    expect(await app.query('SELECT id FROM recently_deleted')).not.toEqual([]);
  });
});

it('adds nothing after the person read that the Undo could not be checked', async () => {
  const { app, undo } = await deleteEntries('e1');
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  await emptyNow(app);
  app.failNext(3, CAME_BACK);
  await app.mend();
  expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
  await app.finish();
  await app.settle();
  expect(screen.queryByText(ONE)).toBeNull();
  expect(screen.queryByText(STILL_THERE)).toBeNull();
});
