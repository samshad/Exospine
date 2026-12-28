import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DAY, entryTarget, lunch, renderBin } from './helpers/bin-app';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const BIN_PATH = '/settings/recently-deleted';
/** Every "Keep for" save fails (it is an upsert), so the change keeps retrying. */
const FAIL_WRITES = {
  sql: "CREATE TRIGGER t BEFORE INSERT ON synced_settings BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};
const pickFifteen = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: 'Keep for' }));
  await user.click(await screen.findByRole('option', { name: '15 days' }));
};

const BIN = 'SELECT title FROM recently_deleted ORDER BY title';
const SETTING = "SELECT value FROM synced_settings WHERE key = 'recentlyDeletedRetentionDays'";
const ago = (ms: number) => Date.now() - ms;

/** One item 10 days old and one fresh, so 7 days would delete the old one and 15 days none. */
const seedBin = () =>
  renderBin([
    { group: 'old', at: ago(10 * DAY), targets: [entryTarget(lunch('o1'))] },
    { group: 'new', at: ago(DAY), targets: [entryTarget(lunch('n1'))] },
  ]);

describe('Keep for', () => {
  it('offers 7, 15 and 30 days and shows 30 by default', async () => {
    const { user } = seedBin();
    const select = await screen.findByRole('combobox', { name: 'Keep for' });
    expect(select).toHaveTextContent('30 days');
    await user.click(select);
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['7 days', '15 days', '30 days']);
  });

  it('saves at once when a shorter value deletes nothing, and updates the intro', async () => {
    const { user, rows } = seedBin();
    await user.click(await screen.findByRole('combobox', { name: 'Keep for' }));
    await user.click(await screen.findByRole('option', { name: '15 days' }));
    expect(await screen.findByText(/stay here for 15 days/)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(async () => {
      expect(await rows(SETTING)).toEqual([{ value: '15' }]);
    });
    expect(await rows(BIN)).toHaveLength(2);
  });

  it('asks before a shorter value that deletes items, and Cancel keeps everything', async () => {
    const { user, rows } = seedBin();
    await user.click(await screen.findByRole('combobox', { name: 'Keep for' }));
    await user.click(await screen.findByRole('option', { name: '7 days' }));
    const dialog = await screen.findByRole('dialog', { name: 'Keep items for 7 days?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Keep for' })).toHaveTextContent('30 days');
    expect(await rows(BIN)).toHaveLength(2);
    expect(await rows(SETTING)).toEqual([]);
  });

  it('Apply & delete saves, deletes the old items with markers and updates the intro', async () => {
    const { user, rows } = seedBin();
    await user.click(await screen.findByRole('combobox', { name: 'Keep for' }));
    await user.click(await screen.findByRole('option', { name: '7 days' }));
    const dialog = await screen.findByRole('dialog', { name: 'Keep items for 7 days?' });
    await user.click(within(dialog).getByRole('button', { name: 'Apply & delete' }));
    expect(await screen.findByText(/stay here for 7 days/)).toBeVisible();
    await waitFor(async () => {
      expect(await rows(BIN)).toEqual([{ title: 'Lunch n1' }]);
    });
    expect(await rows(SETTING)).toEqual([{ value: '7' }]);
    expect(
      await rows("SELECT id FROM delete_markers WHERE table_name = 'recently_deleted'"),
    ).toHaveLength(1);
  });

  it('saves a longer value at once', async () => {
    const { user, rows } = seedBin();
    await user.click(await screen.findByRole('combobox', { name: 'Keep for' }));
    await user.click(await screen.findByRole('option', { name: '7 days' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Apply & delete' }),
    );
    await screen.findByText(/stay here for 7 days/);
    await user.click(screen.getByRole('combobox', { name: 'Keep for' }));
    await user.click(await screen.findByRole('option', { name: '15 days' }));
    expect(await screen.findByText(/stay here for 15 days/)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(async () => {
      expect(await rows(SETTING)).toEqual([{ value: '15' }]);
    });
  });

  it('locks Keep for while its change saves', async () => {
    const controlled = controlledStart(ONBOARDED);
    renderApp({ path: BIN_PATH, start: controlled.start });
    const user = userEvent.setup();
    await screen.findByRole('combobox', { name: 'Keep for' });
    const release = controlled.holdWrites();
    await pickFifteen(user);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Keep for' })).toBeDisabled();
    });
    release();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Keep for' })).toBeEnabled();
    });
    expect(await screen.findByText(/stay here for 15 days/)).toBeVisible();
  });

  it('shows no failure text while Keep for is retrying', async () => {
    const controlled = controlledStart([...ONBOARDED, FAIL_WRITES]);
    renderApp({ path: BIN_PATH, start: controlled.start });
    await pickFifteen(userEvent.setup());
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText(/Could not change Keep for/)).toBeNull();
  });

  it('shows the failure text when Keep for is refused', async () => {
    const controlled = controlledStart(ONBOARDED);
    renderApp({ path: BIN_PATH, start: controlled.start });
    await screen.findByRole('combobox', { name: 'Keep for' });
    controlled.stop();
    await pickFifteen(userEvent.setup());
    expect(await screen.findByText(/Could not change Keep for/)).toBeVisible();
  });
});
