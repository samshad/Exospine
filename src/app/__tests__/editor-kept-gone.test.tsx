/** An editor whose Entry is gone from storage: it closes by itself, or says so; it never offers the old row. */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  button,
  inEditor,
  type KeptApp,
  openEditor,
  pickTo,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

const ROW = 'FROM entries WHERE id = ?';
const HALVES = 'transfer_group = ?';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** The Delete of `id` is kept, and the same Entry is opened again. */
async function reopenDeleted(id: string) {
  const app = await openEditor(`/entries/${id}`, '/entries');
  opened = app;
  app.refuse();
  await press(app, 'Delete');
  expect(queryEditor()).toBeNull();
  await app.go(`/entries/${id}`);
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
  return app;
}

/** The failure text, with Close as the only way on. */
function expectNotOpened() {
  expect(screen.getByText('Could not open the entry. Try again.')).toBeVisible();
  expect(screen.queryByLabelText('Amount')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(button('Close')).toBeEnabled();
}

it.each([
  ['Entry', 'due'],
  ['Transfer', 'mv-out'],
])(
  'An %s that is deleted while the read after it fails is not offered by a later read',
  async (_name, id) => {
    const app = await reopenDeleted(id);
    app.failNext(3, ROW);
    await app.mend();
    // Reads again until none fails any more.
    for (let look = 0; look < 5; look += 1) await app.lookAgain();
    expect(await app.query(`SELECT id FROM entries WHERE id = '${id}'`)).toEqual([]);
    expectNotOpened();
  },
);

it.each([
  ['Entry', 'old'],
  ['Transfer', 'mv-out'],
])('An %s that is gone when its own save is refused is not offered again', async (_name, id) => {
  const app = await openEditor(`/entries/${id}`, '/entries');
  opened = app;
  await typeAmount(app, '20');
  await app.meanwhile([
    { sql: "DELETE FROM entries WHERE id IN ('old', 'mv-out', 'mv-in')" },
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone', 'accounts', 'no-more', 1, 1, 1)`,
    },
  ]);
  // A write that puts a row on a deleted Account is refused, not kept.
  app.changeWithin({ sql: "UPDATE entries SET account_id = 'no-more' WHERE id = 'due'" });
  await press(app);
  await app.lookAgain();
  expectNotOpened();
});

it('An Entry that goes while it is turned into a Transfer: no half of one can be saved', async () => {
  const app = await openEditor('/entries/old', '/entries');
  opened = app;
  await app.user.click(inEditor().getByRole('tab', { name: 'Transfer' }));
  await pickTo(app, /Chequing/);
  await app.meanwhile([{ sql: "DELETE FROM entries WHERE id = 'old'" }]);
  await app.lookAgain();
  expectNotOpened();
});

it('A Transfer opened again closes by itself, also when its halves answer later than its row', async () => {
  const app = await reopenDeleted('mv-out');
  app.slowReads(HALVES, 100);
  await app.mend();
  await app.settle();
  expect(queryEditor()).toBeNull();
});
