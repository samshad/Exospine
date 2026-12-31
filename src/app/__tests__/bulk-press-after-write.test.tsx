/** Two ticks and a press at once, right after a Save or an Undo. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { action, type ActionName, matching, NAMES, openBar } from './helpers/held-bar';
import { editor, startClock } from './helpers/schedule-app';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openBar>>;

/** Ticks Rent and Gym and presses, the last read held where the button stays on the bar. */
async function tickAndPress(app: App, name: ActionName) {
  const { button, box } = action(name);
  await app.tick('Rent');
  const held = name === 'Copy' ? null : app.hold();
  await app.tick('Gym');
  await app.press(button);
  held?.release();
  await app.settle();
  if (box) {
    await box(app);
    await app.settle();
  }
}

/** What the action did to Rent and Gym; a copy adds two rows. */
const onTicked = async (app: App) => (await app.seen()).filter((what) => !what.endsWith(':c'));
const wrote = (name: ActionName) => matching(action(name).wrote);
const expectWrote = (app: App, name: ActionName) =>
  waitFor(async () => {
    expect(await onTicked(app)).toEqual(wrote(name));
  });

/** All that a bar action can change on Cinema, which is not ticked for it. */
const cinema = (app: App) =>
  app.peek(`SELECT title, amount, category_id, goal_id, account_id, book_id, excluded_budget_ids
    FROM entries WHERE id = 'c'`);

describe('right after a Save of an Entry, two ticks and a press', () => {
  it.each(NAMES)('%s runs, on the rows as saved', async (name) => {
    const app = await openBar(name);
    // A Closed Account's Entry is read-only, so for Copy the Save is of the other one.
    const saved = name === 'Copy' ? 'c' : 'a';
    await app.box('Rent');
    await app.go(`/entries/${saved}`);
    const dialog = await editor('Edit entry');
    const amount = await within(dialog).findByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '42');
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await app.go(action(name).path);
    await app.peek('DELETE FROM seen');
    await tickAndPress(app, name);
    await expectWrote(app, name);
    const sql = `SELECT amount FROM entries WHERE id = '${saved}'`;
    if (name === 'Delete') {
      const bin = await app.peek<{ rows_json: string }>('SELECT rows_json FROM recently_deleted');
      expect(bin.map((row) => row.rows_json).join()).toContain('"amount":4200');
    } else {
      expect(await app.peek(sql)).toEqual([{ amount: 4200 }]);
    }
    if (name === 'Copy') return;
    expect((await app.seen()).join()).not.toMatch(/:c\b/);
  });
});

describe('right after Undo of a bulk change, other Entries ticked and a press', () => {
  it.each(NAMES)('%s runs on the two ticked', async (name) => {
    const app = await openBar(name);
    const goal = name === 'Remove from this goal';
    const first: ActionName = goal ? name : 'Category';
    const before = await cinema(app);
    expect(before).toHaveLength(1);
    await app.tick('Cinema');
    await app.press(action(first).button);
    await action(first).box?.(app);
    await app.press('Undo');
    await tickAndPress(app, name);
    await expectWrote(app, name);
    // Cinema is as it was before the undone change.
    expect(await cinema(app)).toEqual(before);
  });
});
