/** #700: a kept switch to a Transfer lands after an Undo that was kept before it. */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openCopyApp } from './helpers/copy-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  openEditor,
  pickTo,
  press,
  queryEditor,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';
import { expectToldOnce, watchLoadError } from './helpers/switch-not-made';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

async function openAgain(app: KeptApp, id: string) {
  await app.go(`/entries/${id}`);
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
}

/** Storage is down from here on: the toast's Undo is pressed, and kept. */
async function keptUndo(app: KeptApp) {
  app.refuse();
  await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
  await app.settle();
}

/**
 * The editor is opened while Undo is still offered, then Undo is pressed and the Entry switched; both
 * are kept. An editor opened after that press waits for the Undo, so it can switch nothing.
 */
async function undoThenSwitch(app: KeptApp, id: string, to: RegExp) {
  await openAgain(app, id);
  await keptUndo(app);
  await app.user.click(inEditor().getByRole('tab', { name: 'Transfer' }));
  await pickTo(app, to);
  await press(app);
  expect(app.unsaved()).toBe(2);
}

async function markedPaid() {
  const app = await openEditor('/entries/due', '/entries');
  opened = app;
  await press(app, 'Mark paid');
  expect(queryEditor()).toBeNull();
  return app;
}

/** Rent is marked paid, then that is undone and the Entry switched while storage is down. */
async function unpaidMeanwhile() {
  const app = await markedPaid();
  await undoThenSwitch(app, 'due', /Chequing/);
  return app;
}

/** An Entry is copied, then that is undone and the copy switched while storage is down. */
async function deletedMeanwhile() {
  const app = await openCopyApp();
  opened = app;
  const counted = () => app.query('SELECT COUNT(*) AS n FROM entries');
  await app.select('One');
  const before = await counted();
  await app.pickSavings();
  await app.press();
  const [copy] = await app.query<{ id: string }>("SELECT id FROM entries WHERE account_id = 'sav'");
  await undoThenSwitch(app, copy?.id ?? 'no copy', /Cash/);
  return { app, counted, before };
}

it('keeps an editor opened while the Undo waits off, and turns it on again after', async () => {
  const app = await markedPaid();
  await keptUndo(app);
  await openAgain(app, 'due');
  expect(button('Save')).toBeDisabled();
  expect(amountField()).toBeDisabled();
  await app.mend();
  await app.settle();
  expect(button('Save')).toBeEnabled();
  expect(amountField()).toBeEnabled();
});

it.each([
  ['unpaid', unpaidMeanwhile],
  ['deleted', async () => (await deletedMeanwhile()).app],
])('closes the open editor and says once why, for an Entry %s meanwhile', async (_how, arrange) => {
  const app = await arrange();
  const flashed = watchLoadError();
  await app.mend();
  await app.settle();
  await expectToldOnce(flashed);
});

it('says why once when the editor of a kept switch was closed', async () => {
  const app = await unpaidMeanwhile();
  await app.go('/entries');
  expect(queryEditor()).toBeNull();
  const flashed = watchLoadError();
  await app.mend();
  await app.settle();
  await expectToldOnce(flashed);
});

it('never leaves one half waiting and one paid after an Undo of Mark paid', async () => {
  const app = await unpaidMeanwhile();
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(await app.query("SELECT status FROM entries WHERE title = 'Rent'")).toEqual([
    { status: 'scheduled' },
  ]);
});

it('never adds one half alone after an Undo took the copied Entry away', async () => {
  const { app, counted, before } = await deletedMeanwhile();
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(await app.copies()).toEqual([]);
  expect(await counted()).toEqual(before);
});
