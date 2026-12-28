import { type Account, type AccountId, type CurrencyCode } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DAY,
  entryTarget,
  itemRow,
  lunch,
  NOW,
  renderBin,
  transferTarget,
} from './helpers/bin-app';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const BIN = 'SELECT title FROM recently_deleted ORDER BY title';
const ENTRIES = 'SELECT id FROM entries ORDER BY id';
const ago = (ms: number) => NOW - ms;

describe('Recently Deleted page', () => {
  it('opens by URL with the kicker, title and the intro with the retention', async () => {
    renderBin([]);
    expect(await screen.findByRole('heading', { name: 'Recently Deleted' })).toBeVisible();
    expect(screen.getByText('Workspace Tool')).toBeVisible();
    expect(
      screen.getByText(
        'Entries you deleted stay here for 30 days, on every device. Restore one to bring it back everywhere.',
      ),
    ).toBeVisible();
  });

  it('shows the empty state, with no Empty now, only after it has loaded', async () => {
    renderBin([]);
    expect(screen.queryByText('Nothing was deleted lately.')).toBeNull();
    expect(await screen.findByText('Nothing was deleted lately.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Empty now' })).toBeNull();
  });

  it('purges expired items on open without keeping them, and keeps the rest', async () => {
    const { rows } = renderBin([
      { group: 'old', at: ago(31 * DAY), targets: [entryTarget(lunch('o1'))] },
      { group: 'new', at: ago(DAY), targets: [entryTarget(lunch('n1'))] },
    ]);
    expect(await itemRow('Lunch n1')).toBeVisible();
    await waitFor(async () => {
      expect(await rows(BIN)).toEqual([{ title: 'Lunch n1' }]);
    });
    expect(
      await rows("SELECT id FROM delete_markers WHERE table_name = 'recently_deleted'"),
    ).toEqual([]);
  });

  it('lists newest first with badges and a summary, and groups of two or more', async () => {
    renderBin([
      { group: 'a', at: ago(3000), targets: [entryTarget(lunch('e1'))] },
      {
        group: 'b',
        at: ago(2000),
        targets: [entryTarget(lunch('e2')), entryTarget(lunch('e3'))],
      },
      {
        group: 'c',
        at: ago(1000),
        targets: [transferTarget('Chequing', 'Cash', 'chq', 'default')],
      },
    ]);
    await screen.findByRole('list', {}, { timeout: 3000 }).catch(() => null);
    const items = await screen.findAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
      'Chequing → Cash',
      'Lunch e3',
      'Lunch e2',
      'Lunch e1',
    ]);
    const transfer = await itemRow('Chequing → Cash');
    expect(within(transfer).getByText('Transfer')).toBeVisible();
    expect(within(transfer).getByText(/Dec 12, 2026/)).toBeVisible();
    const entry = await itemRow('Lunch e1');
    expect(within(entry).getByText('Entry')).toBeVisible();
    expect(within(entry).getByText(/Cash/)).toBeVisible();
    expect(screen.getByText('Deleted together \u00b7 2 entries')).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Restore all' })).toHaveLength(1);
  });

  it('restores one item of a group and says so', async () => {
    const { user, rows } = renderBin([
      { group: 'b', at: ago(2000), targets: [entryTarget(lunch('e2')), entryTarget(lunch('e3'))] },
    ]);
    await user.click(within(await itemRow('Lunch e2')).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('listitem', { name: 'Lunch e2' })).toBeNull();
    });
    expect(await rows(ENTRIES)).toEqual([{ id: 'e2' }]);
    expect(await rows(BIN)).toEqual([{ title: 'Lunch e3' }]);
  });

  it('opens a Transfer on a tap, lists both halves and restores it', async () => {
    const { user, rows } = renderBin([
      {
        group: 'c',
        at: ago(1000),
        targets: [transferTarget('Chequing', 'Cash', 'chq', 'default')],
      },
    ]);
    const row = await itemRow('Chequing → Cash');
    await user.click(within(row).getByRole('button', { name: /Chequing → Cash/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Chequing')).toBeVisible();
    expect(within(dialog).getByText('Cash')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Transfer restored')).toBeVisible();
    expect(await rows(ENTRIES)).toEqual([{ id: 'Cash-in' }, { id: 'Chequing-out' }]);
  });

  it('restores a whole group with Restore all', async () => {
    const { user, rows } = renderBin([
      { group: 'b', at: ago(2000), targets: [entryTarget(lunch('e2')), entryTarget(lunch('e3'))] },
    ]);
    await user.click(await screen.findByRole('button', { name: 'Restore all' }));
    expect(await screen.findByText('2 entries restored')).toBeVisible();
    expect(await rows(ENTRIES)).toEqual([{ id: 'e2' }, { id: 'e3' }]);
  });

  it('asks before Delete forever, and Cancel keeps the item', async () => {
    const { user, rows } = renderBin([
      { group: 'a', at: ago(1000), targets: [entryTarget(lunch('e1'))] },
    ]);
    await user.click(
      within(await itemRow('Lunch e1')).getByRole('button', { name: 'Delete forever' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Delete forever?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows(BIN)).toEqual([{ title: 'Lunch e1' }]);
  });

  it('deletes forever after the confirm and shows the toast', async () => {
    const { user, rows } = renderBin([
      { group: 'a', at: ago(1000), targets: [entryTarget(lunch('e1'))] },
    ]);
    await user.click(
      within(await itemRow('Lunch e1')).getByRole('button', { name: 'Delete forever' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Delete forever?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete forever' }));
    expect(await screen.findByText('Deleted forever: Lunch e1')).toBeVisible();
    expect(await rows(BIN)).toEqual([]);
    expect(await rows(ENTRIES)).toEqual([]);
    expect(await screen.findByText('Nothing was deleted lately.')).toBeVisible();
  });

  it('shows no failure text while Delete forever is retrying', async () => {
    const { user, rows } = renderBin([
      { group: 'a', at: ago(1000), targets: [entryTarget(lunch('e1'))] },
    ]);
    const row = await itemRow('Lunch e1');
    await rows(`CREATE TRIGGER refuse_purge BEFORE DELETE ON recently_deleted
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    await user.click(within(row).getByRole('button', { name: 'Delete forever' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete forever?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete forever' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText(/Could not delete/)).toBeNull();
  });

  it('shows no failure text while Empty now is retrying', async () => {
    const { user, rows } = renderBin([
      { group: 'a', at: ago(1000), targets: [entryTarget(lunch('e1'))] },
    ]);
    await itemRow('Lunch e1');
    await rows(`CREATE TRIGGER refuse_empty BEFORE DELETE ON recently_deleted
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    await user.click(await screen.findByRole('button', { name: 'Empty now' }));
    const dialog = await screen.findByRole('dialog', { name: 'Empty Recently Deleted?' });
    await user.click(within(dialog).getByRole('button', { name: 'Empty now' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText(/Could not empty/)).toBeNull();
  });

  it('empties everything after the confirm', async () => {
    const { user, rows } = renderBin([
      { group: 'a', at: ago(2000), targets: [entryTarget(lunch('e1'))] },
      { group: 'b', at: ago(1000), targets: [entryTarget(lunch('e2'))] },
    ]);
    await user.click(await screen.findByRole('button', { name: 'Empty now' }));
    const dialog = await screen.findByRole('dialog', { name: 'Empty Recently Deleted?' });
    await user.click(within(dialog).getByRole('button', { name: 'Empty now' }));
    expect(await screen.findByText('Recently Deleted emptied')).toBeVisible();
    expect(await rows(BIN)).toEqual([]);
  });

  it('renders a deleted Account without "Other account" and says "Account restored" on restore', async () => {
    const savings: Account = {
      id: 'sav-1' as AccountId,
      name: 'Savings',
      type: 'savings',
      last4: null,
      currency: 'CAD' as CurrencyCode,
      defaultBookId: null,
      colour: null,
      sortOrder: 5,
      isDefault: false,
      isClosed: false,
    };
    const { user, rows } = renderBin([
      { group: 'acc-1', at: ago(1000), targets: [{ type: 'account', account: savings }] },
    ]);
    const row = await itemRow('Savings');
    expect(within(row).getByText('Account')).toBeVisible();
    expect(within(row).queryByText('Other account')).toBeNull();
    await user.click(within(row).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Account restored')).toBeVisible();
    expect(await rows(BIN)).toEqual([]);
    expect(await rows("SELECT id, is_closed FROM accounts WHERE id = 'sav-1'")).toEqual([
      { id: 'sav-1', is_closed: 0 },
    ]);
  });

  it('says Recently Deleted could not load and shows it after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /recently_deleted/;
    renderApp({ path: '/settings/recently-deleted', start: controlled.start });
    expect(await screen.findByText('Could not load Recently Deleted.')).toBeVisible();
    expect(screen.getByRole('alert')).toBeVisible();
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(await screen.findByText('Nothing was deleted lately.')).toBeVisible();
    expect(screen.queryByText('Could not load Recently Deleted.')).toBeNull();
  });
});
