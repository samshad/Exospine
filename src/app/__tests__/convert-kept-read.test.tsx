/** #700: what a switch to a Transfer stores, and what the person reads, row by row. */
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  inEditor,
  type KeptApp,
  openEditor,
  pickTo,
  press,
  queryEditor,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';
import { expectToldOnce, NOT_MADE_TEXT, watchLoadError } from './helpers/switch-not-made';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** The paid Entry `old` on its Transfer tab, one press short of the switch. */
async function toSwitch() {
  const app = await openEditor('/entries/old', '/entries');
  opened = app;
  await app.user.click(inEditor().getByRole('tab', { name: 'Transfer' }));
  await pickTo(app, /Chequing/);
  return app;
}

const halves = (app: KeptApp) =>
  app.query("SELECT kind, status FROM entries WHERE title = 'Bread' ORDER BY id");
const BOTH = [
  { kind: 'transfer', status: 'posted' },
  { kind: 'transfer', status: 'posted' },
];

async function expectSaved(app: KeptApp) {
  expect(queryEditor()).toBeNull();
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  expect(screen.queryByText(NOT_MADE_TEXT)).toBeNull();
  expect(await halves(app)).toEqual(BOTH);
  expect(app.unsaved()).toBe(0);
}

it('writes both halves at once', async () => {
  const app = await toSwitch();
  await press(app);
  await expectSaved(app);
});

it('writes both halves once when the switch was kept first', async () => {
  const app = await toSwitch();
  app.refuse();
  await press(app);
  await app.mend();
  await expectSaved(app);
});

it('is not read as refused when the answer was lost and it is sent again', async () => {
  const app = await toSwitch();
  app.loseAnswer();
  await press(app);
  await app.retry();
  await expectSaved(app);
});

// Storage lets no one half go alone, so a deleted new half takes the Entry with it.
it('changes nothing when the new half was deleted before it is sent again', async () => {
  const app = await toSwitch();
  app.loseAnswer();
  await press(app);
  await app.meanwhile([
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        SELECT 'gone-' || id, 'entries', id, 1, 1, 1 FROM entries WHERE title = 'Bread'`,
    },
    { sql: "DELETE FROM entries WHERE title = 'Bread'" },
  ]);
  await app.retry();
  expect(queryEditor()).toBeNull();
  expect(screen.queryByText(NOT_MADE_TEXT)).toBeNull();
  expect(await halves(app)).toEqual([]);
  expect(app.unsaved()).toBe(0);
});

it('counts a switch as saved when the check of it cannot be read', async () => {
  const app = await toSwitch();
  app.failNext(1, 'SELECT EXISTS (SELECT 1 FROM entries WHERE id = ?)');
  await press(app);
  await expectSaved(app);
});

it('tells the next start of a switch that was not made at a handover', async () => {
  const app = await toSwitch();
  app.refuse();
  await press(app);
  await app.meanwhile([
    { sql: "UPDATE entries SET status = 'scheduled', schedule_kind = 'upcoming' WHERE id = 'old'" },
  ]);
  app.work();
  // Counted only when the handover waited for the check.
  app.slowReads('SELECT EXISTS (SELECT 1 FROM entries WHERE id = ?)', 80);
  await app.finish();
  expect(app.unsavedAtNextStart()).toBe('1');
  await expectToldOnce(() => false);
});

it('tells the next start nothing of a switch that was made at a handover', async () => {
  const app = await toSwitch();
  app.loseAnswer();
  await press(app);
  await app.finish();
  expect(app.unsavedAtNextStart()).toBe('0');
  await app.settle();
  await expectSaved(app);
});

it.each([
  [
    'unpaid',
    "UPDATE entries SET status = 'scheduled', schedule_kind = 'upcoming' WHERE id = 'old'",
  ],
  ['skipped', "UPDATE entries SET status = 'skipped', schedule_kind = 'upcoming' WHERE id = 'old'"],
  ['deleted', "DELETE FROM entries WHERE id = 'old'"],
])('says why once when the Entry was %s right before the write', async (_how, sql) => {
  const app = await toSwitch();
  app.changeBefore({ sql });
  const flashed = watchLoadError();
  await press(app);
  await expectToldOnce(flashed);
  const made = "SELECT COUNT(*) AS n FROM entries WHERE title = 'Bread' AND kind = 'transfer'";
  expect(await app.query(made)).toEqual([{ n: 0 }]);
});

it('keeps the editor open on any other refusal', async () => {
  const app = await toSwitch();
  app.changeWithin({ sql: "UPDATE entries SET amount = 1 WHERE id = 'old'" });
  await press(app);
  expect(queryEditor()).not.toBeNull();
  expect(inEditor().getByRole('combobox', { name: 'To' })).toHaveTextContent(/Chequing/);
  expect(screen.queryByText(NOT_MADE_TEXT)).toBeNull();
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  expect(app.unsaved()).toBe(0);
});
