/** The Undo of a deleted Entry without a loan that was written, but could not be checked. */
import { entrySeed } from '@/db/testing';
import { testEntry } from '@/db/testing/entry-fixture';
import type { EntryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const UNCHECKED =
  'Could not check whether this was undone. Look in Recently Deleted before you try again.';
/** SQL only `countCameBack` sends: the check after the write of an Undo. */
const CAME_BACK = 'CROSS JOIN entries e ON e.id = k.value';

it.each(['at once', 'after it was kept'])('says so once, %s, and names no loan', async (when) => {
  const app = await openKeptApp(
    '/entries',
    entrySeed([testEntry({ id: 'e1' as EntryId, title: 'Groceries', categoryId: null })]),
  );
  await app.user.click(await screen.findByRole('checkbox', { name: 'Select Groceries' }));
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  if (when !== 'at once') app.refuse();
  app.failNext(3, CAME_BACK);
  await app.user.click(undo);
  if (when !== 'at once') {
    await app.settle();
    expect(screen.queryByText(UNCHECKED)).toBeNull();
    await app.mend();
  }
  expect(await screen.findAllByText(UNCHECKED, {}, { timeout: 4000 })).toHaveLength(1);
  await app.settle();
  expect(screen.getAllByText(UNCHECKED)).toHaveLength(1);
  expect(await app.query('SELECT id FROM entries')).toEqual([{ id: 'e1' }]);
});
