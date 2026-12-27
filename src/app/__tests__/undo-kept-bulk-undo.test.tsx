/** The Undo of a bulk action that waits holds the Entries it writes (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  type ActionName,
  ACTIONS,
  binned,
  openEditor,
  stored,
  undoKept,
  written,
} from './helpers/bulk-undo';
import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const names = Object.keys(ACTIONS) as ActionName[];

/** Rent as it was before the action, and no other row: a copy is taken away again. */
const UNDONE = (name: ActionName) => [
  {
    original: 1,
    title: 'Rent',
    account_id: 'old',
    category_id: 'cat-food',
    excluded_budget_ids: '[]',
    goal_id: name === 'remove from a goal' ? 'g1' : null,
  },
];

/** The editor of what the Undo writes is opened and `press`ed; then storage works again. */
async function meanwhile(
  name: ActionName,
  press: (app: App, dialog: Dialog) => Promise<void>,
): Promise<{ app: App; waited: boolean }> {
  const app = await undoKept(name);
  opened = app;
  const dialog = await openEditor(app, await written(app, name));
  const waited = dialog.queryByText(KEPT_LINE) !== null;
  await press(app, dialog);
  await app.settle();
  await app.mend();
  await app.retry();
  return { app, waited };
}

type App = Awaited<ReturnType<typeof undoKept>>;
type Dialog = Awaited<ReturnType<typeof openEditor>>;

it.each(names)('%s: a title saved while the Undo waits does not replace it', async (name) => {
  const { app, waited } = await meanwhile(name, async ({ user }, dialog) => {
    await user.type(dialog.getByLabelText('Title (optional)'), ' office');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
  });
  expect(await stored(app)).toEqual(UNDONE(name));
  expect(waited).toBe(true);
  expect(screen.queryByText('Saved.')).toBeNull();
});

it.each(names)('%s: a Delete while the Undo waits does not keep the change', async (name) => {
  const { app, waited } = await meanwhile(name, async ({ user }, dialog) => {
    await user.click(dialog.getByRole('button', { name: 'Delete' }));
  });
  expect(await stored(app)).toEqual(UNDONE(name));
  expect(await binned(app)).toEqual([]);
  expect(waited).toBe(true);
});
