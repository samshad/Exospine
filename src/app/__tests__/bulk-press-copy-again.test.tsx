/** "Copy to account…" pressed while the same ticks are read again, after an Undo. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toasts } from './helpers/bulk-undo';
import { action, openBar } from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';
import { tickedRowsRead } from './helpers/ticked-read';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const COPY = 'Copy to account…';

describe('Copy pressed while the ticked row is read again after Undo of another Entry', () => {
  it.each([1, 2])('%i press: one box, and one copy of the ticked Entry', async (presses) => {
    const app = await openBar('Copy');
    await app.tick('Cinema');
    await app.press('Category');
    await action('Category').box?.(app);
    await app.settle();
    await app.tick('Rent');
    await screen.findByRole('button', { name: COPY });
    await app.settle();

    const read = tickedRowsRead();
    const held = app.hold(read.match);
    await app.press('Undo');
    await app.settle();
    // The Undo is stored, and the read of Rent that follows it is still waiting.
    expect(await app.peek("SELECT category_id FROM entries WHERE id = 'c'")).toEqual([
      { category_id: 'cat-food' },
    ]);
    expect(read.asked).toHaveLength(1);
    await app.peek('DELETE FROM seen');
    for (let press = 0; press < presses; press += 1) await app.press(COPY);
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.seen()).toEqual([]);

    held.release();
    await app.settle();
    // Throws when there are two.
    const box = within(await screen.findByRole('dialog'));
    expect(box.getByRole('button', { name: 'Copy' })).toBeVisible();
    await action('Copy').box?.(app);
    await app.settle();
    const copied = () => toasts().filter((text) => text.startsWith('Copied 1 to Savings.'));
    await waitFor(() => {
      expect(copied()).toHaveLength(1);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.seen()).toEqual([expect.stringMatching(/^INSERT:/)]);
    expect(
      await app.peek("SELECT title, account_id FROM entries WHERE id NOT IN ('a', 'b', 'c')"),
    ).toEqual([{ title: 'Rent', account_id: 'sav' }]);
  });
});
