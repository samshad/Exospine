/** A Restore of a Transfer half that no longer fits: one that waited to be saved, and one pressed again (#700). */
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { buildDeleteBundle, type Entry, type MinorUnits, utcMillis } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { account, half, itemRow, NOW } from './helpers/bin-app';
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

const REASON = 'The two sides of the transfer would no longer match.';
const LOST: Entry = half('lost', 'chq', 'outflow');
const WRONG: Entry = { ...half('live', 'sav', 'inflow'), amount: 999 as MinorUnits };

async function openBin(live: readonly Entry[]) {
  const target = {
    type: 'transfer',
    halves: [LOST],
    fromName: 'Chequing',
    toName: 'Savings',
  } as const;
  const app = await openKeptApp('/settings/recently-deleted', [
    account('chq', 'Chequing'),
    account('sav', 'Savings'),
    ...entrySeed([LOST]),
    ...deleteBundleStatements(buildDeleteBundle([target], utcMillis(NOW - 1000), 'g')),
    ...entrySeed([...live]),
  ]);
  const press = async () =>
    app.user.click(
      within(await itemRow('Chequing → Savings')).getByRole('button', { name: 'Restore' }),
    );
  await itemRow('Chequing → Savings');
  await app.settle();
  const ids = async (sql: string) => (await app.query<{ id: string }>(sql)).map(({ id }) => id);
  const stored = async () => ({
    live: await ids('SELECT id FROM entries'),
    binned: await ids('SELECT item_id AS id FROM recently_deleted'),
  });
  return { ...app, press, stored };
}

const STAYED = { live: ['live'], binned: ['tg'] };

it('is not saved, with the reason, when a wrong half arrived while the Restore waited', async () => {
  const app = await openBin([]);
  app.refuse();
  await app.press();
  await waitFor(() => {
    expect(app.unsaved()).toBe(1);
  });
  await app.meanwhile(entrySeed([WRONG]));
  await app.mend();
  expect(await screen.findByText(new RegExp(REASON))).toBeVisible();
  expect(screen.queryByText('Transfer restored')).toBeNull();
  expect(app.unsaved()).toBe(0);
  expect(await app.stored()).toEqual(STAYED);
});

it('shows the same dialog when Restore is pressed again, and writes nothing', async () => {
  const app = await openBin([WRONG]);
  for (const _press of ['first', 'again']) {
    await app.press();
    const dialog = within(await screen.findByRole('dialog', { name: 'Cannot restore transfer' }));
    expect(dialog.getByText(REASON)).toBeVisible();
    expect(await app.stored()).toEqual(STAYED);
    await app.user.click(dialog.getByRole('button', { name: 'OK' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  }
  expect(await app.stored()).toEqual(STAYED);
});
