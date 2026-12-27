// What the person reads when a Restore brings nothing back (#738).
import type { Statement } from '@/db';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '@/db/repositories/recently-deleted-repository';
import { emptyAllStatements } from '@/db/repositories/recently-deleted-restore';
import { entrySeed } from '@/db/testing';
import { buildDeleteBundle, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { entryTarget, itemRow, lunch, NOW } from './helpers/bin-app';
import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const GONE = 'That item is no longer in Recently Deleted.';
/** By what was pressed: one row, or "Restore all" of two. */
const TOLD = { one: GONE, all: 'Those items are no longer in Recently Deleted.' };
const UNCHECKED =
  'Could not check whether this was restored. Look in Recently Deleted before you try again.';
const LEFT_BIN = 'SELECT 1 FROM json_each(?) k CROSS JOIN recently_deleted';

/** Recently Deleted with two Entries of one delete action, and what "Empty now" would write. */
async function openBin() {
  const entries = [lunch('e1'), lunch('e2')];
  const bundle = buildDeleteBundle(entries.map(entryTarget), utcMillis(NOW - 1000), 'g');
  const app = await openKeptApp('/settings/recently-deleted', [
    ...entrySeed(entries),
    ...deleteBundleStatements(bundle),
  ]);
  await itemRow('Lunch e1');
  await app.settle();
  const items = await listAllBinItems({
    query: app.query,
  });
  const drop: Statement[] = emptyAllStatements(items, utcMillis(NOW));
  const dropAll = async () => {
    await app.meanwhile(drop);
  };
  const one = async () => {
    const row = await itemRow('Lunch e1');
    await app.user.click(within(row).getByRole('button', { name: 'Restore' }));
  };
  const all = () => app.user.click(screen.getByRole('button', { name: 'Restore all' }));
  return { ...app, dropAll, one, all };
}

const onlyOnce = async (app: Awaited<ReturnType<typeof openBin>>, text: string) => {
  expect(await screen.findByText(text)).toBeVisible();
  await app.settle();
  expect(screen.getAllByText(text)).toHaveLength(1);
};

it.each(['one', 'all'] as const)('a waited-for Restore of %s that found nothing', async (how) => {
  const app = await openBin();
  // As the expiry purge does: gone before the write, with no marker.
  app.changeBefore({ sql: 'DELETE FROM recently_deleted', params: [] });
  await app[how]();
  await onlyOnce(app, TOLD[how]);
  expect(screen.queryByText(/restored/)).toBeNull();
});

it.each(['one', 'all'] as const)('a late Restore of %s, with the page left', async (how) => {
  const app = await openBin();
  app.refuse();
  await app[how]();
  await app.settle();
  await app.go('/settings');
  await app.dropAll();
  await app.mend();
  await onlyOnce(app, TOLD[how]);
});

it('is not told again after the person read that it could not be checked', async () => {
  const app = await openBin();
  app.refuse();
  await app.one();
  await app.settle();
  await app.dropAll();
  app.failNext(3, LEFT_BIN);
  await app.mend();
  expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
  await app.finish();
  await app.settle();
  expect(screen.queryByText(GONE)).toBeNull();
});
