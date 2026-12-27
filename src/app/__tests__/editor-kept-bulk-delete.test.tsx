/** An editor opened on a row whose Delete from the Selection bar is kept (#663). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  openEditor,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** Presses rest for a moment after a dialog closed. */
const rest = () => new Promise((done) => setTimeout(done, 600));

/** The row `title` is deleted from the Selection bar while storage is down, then `id` is opened. */
async function openDeleted(title: string, id: string) {
  const app = await openEditor(`/entries/${id}`, '/entries');
  opened = app;
  // The list shows a Transfer once it is posted.
  await app.meanwhile([
    {
      sql: `UPDATE entries SET status = 'posted', schedule_kind = NULL,
        due_on = NULL, occurred_on = '2026-12-11' WHERE transfer_group = 'mv'`,
    },
  ]);
  await app.lookAgain();
  await app.go(-1);
  await app.settle();
  await rest();
  await app.user.click(screen.getByRole('checkbox', { name: `Select ${title}` }));
  app.refuse();
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await app.settle();
  await app.go(`/entries/${id}`);
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
  return app;
}

function expectLocked() {
  expect(amountField()).toBeDisabled();
  expect(button('Save')).toBeDisabled();
  expect(button('Cancel')).toBeEnabled();
}

const countRows = (app: KeptApp) => app.query<{ n: number }>('SELECT COUNT(*) AS n FROM entries');

it('An Entry can be neither edited nor turned into a Transfer; the editor closes once it is gone', async () => {
  const app = await openDeleted('Bread', 'old');
  const [before] = await countRows(app);
  expectLocked();
  expect(inEditor().getByRole('tab', { name: 'Transfer' })).toBeDisabled();
  await app.mend();
  await app.settle();
  expect(queryEditor()).toBeNull();
  expect(await app.query("SELECT id FROM entries WHERE id = 'old'")).toEqual([]);
  // No half of a Transfer was added.
  expect(await countRows(app)).toEqual([{ n: (before?.n ?? 0) - 1 }]);
});

it.each(['mv-out', 'mv-in'])(
  'A Transfer opened from %s closes too, and both halves go',
  async (id) => {
    const app = await openDeleted('Chequing → Cash', id);
    expectLocked();
    await app.mend();
    await app.settle();
    expect(queryEditor()).toBeNull();
    expect(await app.query("SELECT id FROM entries WHERE id IN ('mv-out', 'mv-in')")).toEqual([]);
  },
);

it('A Delete that is dropped for good: the editor is on again and saves', async () => {
  const app = await openDeleted('Bread', 'old');
  expectLocked();
  await app.meanwhile([
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone', 'accounts', 'no-more', 1, 1, 1)`,
    },
  ]);
  // A write that puts a row on a deleted Account is refused, not kept.
  app.changeWithin({ sql: "UPDATE entries SET account_id = 'no-more' WHERE id = 'due'" });
  await app.retry();
  expect(amountField()).toBeEnabled();
  app.work();
  await typeAmount(app, '20');
  await press(app);
  expect(await app.query("SELECT amount FROM entries WHERE id = 'old'")).toEqual([
    { amount: 2000 },
  ]);
});
