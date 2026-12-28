/** A7 (#696): a Transfer or a lone half deleted from the editor, shown in Recently Deleted and undone. */
import { entrySeed } from '@/db/testing';
import { DEFAULT_ACCOUNT_ID } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, half, itemRow } from './helpers/bin-app';
import { keptStart } from './helpers/kept-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const out = half('out', 'chq', 'outflow');
const into = half('in', DEFAULT_ACCOUNT_ID, 'inflow');

const OUT_ROW = {
  id: 'out',
  account_id: 'chq',
  direction: 'outflow',
  amount: 1250,
};
const IN_ROW = {
  id: 'in',
  account_id: DEFAULT_ACCOUNT_ID,
  direction: 'inflow',
  amount: 1250,
};

const ROWS = 'SELECT id, account_id, direction, amount FROM entries ORDER BY id';

describe('Delete a Transfer from the editor, then Undo', () => {
  it.each([
    { name: 'both halves', open: 'out', halves: [out, into], title: 'Chequing → Cash' },
    { name: 'a lone outflow half', open: 'out', halves: [out], title: 'Chequing → Other account' },
    { name: 'a lone inflow half', open: 'in', halves: [into], title: 'Other account → Cash' },
  ])('$name: Recently Deleted reads "$title"', async ({ open, halves, title }) => {
    const before = halves.length === 2 ? [IN_ROW, OUT_ROW] : open === 'out' ? [OUT_ROW] : [IN_ROW];
    const app = keptStart([...ONBOARDED, account('chq', 'Chequing'), ...entrySeed(halves)]);
    const { router } = renderApp({ path: `/entries/${open}`, start: app.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const remove = await within(dialog).findByRole('button', { name: 'Delete' });
    await waitFor(() => {
      expect(remove).toBeEnabled();
    });
    expect(await app.query(ROWS)).toEqual(before);

    await user.click(remove);
    expect(await screen.findByText('Transfer deleted')).toBeVisible();
    expect(await app.query(ROWS)).toEqual([]);

    await router.navigate('/settings/recently-deleted');
    expect(await itemRow(title)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await app.query(ROWS)).toEqual(before);
    });
    await waitFor(() => {
      expect(screen.queryByRole('listitem', { name: title })).toBeNull();
    });
  });
});
