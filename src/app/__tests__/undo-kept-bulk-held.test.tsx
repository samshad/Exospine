/** What a bulk action does while a ticked Entry is still being saved (#700). */
import { holdEntryIds } from '@/components/domain/held-entries';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  keepUndo,
  moveToSavings,
  openBulk,
  paid,
  pickSavings,
  press,
  rent,
  savings,
  stored,
  tick,
  toasts,
  WAITS,
} from './helpers/kept-bulk';
import { openKeptApp } from './helpers/kept-app';
import { binned, NOTHING_PAID, payments, payNow, undoKept } from './helpers/kept-loan-undo';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const PAID = { status: 'posted', occurred_on: '2026-12-12' };
const rentBox = () => screen.getByRole('checkbox', { name: 'Select Rent' });

async function ticked(extra?: Parameters<typeof openBulk>[0]) {
  const app = await openBulk(extra);
  opened = app;
  await keepUndo(app);
  await app.go('/entries');
  await tick(app);
  return app;
}

it('after a failed save it says how many changes are not saved, and writes nothing', async () => {
  const app = await ticked();
  await app.write('other', { sql: 'DELETE FROM entries WHERE 0' });
  expect(app.unsaved()).toBe(2);
  await press(app, 'Delete');
  expect(toasts()).toContain('2 changes not saved. Retrying…');
  expect(app.unsaved()).toBe(2);
  expect(await stored(app)).toMatchObject({ rows: [PAID], bin: [] });
  expect(rentBox()).toBeChecked();
});

it('while an ordinary save is on its way it writes nothing and says nothing of it', async () => {
  const app = await openBulk();
  opened = app;
  const undo = await paid(app);
  const land = app.hold();
  await app.user.click(undo);
  await app.go('/entries');
  await tick(app);
  await press(app, 'Delete');
  expect(toasts().join()).not.toContain('not saved');
  expect(rentBox()).toBeChecked();
  land();
  await app.settle();
  expect(await stored(app)).toMatchObject({ rows: [WAITS], bin: [] });
});

it('pressed again once storage works, Delete deletes the unpaid Entry', async () => {
  const app = await ticked();
  await press(app, 'Delete');
  await app.mend();
  await press(app, 'Delete');
  expect(toasts().join()).toContain('Deleted 1 entry.');
  expect(await stored(app)).toMatchObject({ rows: [], bin: [WAITS] });
});

it('pressed again once storage works, Move moves it and says so', async () => {
  const app = await ticked();
  await moveToSavings(app);
  await app.mend();
  await moveToSavings(app);
  expect(await screen.findByText('1 moved to Savings.')).toBeVisible();
  expect((await stored(app)).rows).toMatchObject([{ ...WAITS, account_id: 'sav' }]);
});

it('waits as a whole, but not for an Entry that is not ticked', async () => {
  const power = testEntry({
    id: 'p1' as EntryId,
    title: 'Power',
    occurredOn: '2026-12-04' as CivilDate,
  });
  const app = await ticked([rent, power]);
  app.work();
  await tick(app, 'Power');
  await press(app, 'Delete');
  expect((await stored(app)).bin).toEqual([]);
  await tick(app);
  await press(app, 'Delete');
  expect(toasts().join()).toContain('Deleted 1 entry.');
  expect((await stored(app)).bin).toMatchObject([{ occurred_on: '2026-12-04' }]);
});

it('a hold that begins while the Move dialog is open leaves it open, and nothing moves', async () => {
  const app = await openKeptApp('/entries', [
    savings,
    ...entrySeed([testEntry({ id: 'w1' as EntryId, title: 'Rent' })]),
  ]);
  opened = app;
  await tick(app);
  await pickSavings(app);
  let settled: () => void = () => undefined;
  const held = holdEntryIds(
    ['w1' as EntryId],
    new Promise<void>((done) => {
      settled = done;
    }),
  );
  await press(app, 'Move');
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(toasts()).toEqual([]);
  expect((await stored(app)).rows).not.toMatchObject([{ account_id: 'sav' }]);
  settled();
  await held;
  await press(app, 'Move');
  expect((await stored(app)).rows).toMatchObject([{ account_id: 'sav' }]);
});

it('Undo pressed beside the open Move dialog: Move never says it moved what it did not', async () => {
  const app = await openBulk();
  opened = app;
  const undo = await paid(app);
  await app.go('/entries');
  await tick(app);
  await pickSavings(app);
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  await press(app, 'Move');
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(app.unsaved()).toBe(1);
  await app.mend();
  // The dialog still holds the paid row, which the Undo has changed since.
  await press(app, 'Move');
  expect(toasts().join()).toContain('Nothing changed.');
  expect(toasts().join()).not.toContain('moved to Savings');
  expect((await stored(app)).rows).toMatchObject([WAITS]);
  await moveToSavings(app);
  expect((await stored(app)).rows).toMatchObject([{ ...WAITS, account_id: 'sav' }]);
});

it('a Transfer whose Undo is kept waits too', async () => {
  const app = await openKeptApp('/entries/scheduled', [
    savings,
    accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
    ...entrySeed(
      testTransfer('mv', 'chq' as AccountId, 'sav' as AccountId, {
        status: 'scheduled',
        scheduleKind: 'upcoming',
        occurredOn: '2026-12-05' as CivilDate,
        dueOn: '2026-12-05' as CivilDate,
      }),
    ),
  ]);
  opened = app;
  await keepUndo(app);
  await app.go('/entries');
  await tick(app, 'Chequing → Savings');
  await press(app, 'Delete');
  expect(await stored(app)).toMatchObject({ rows: [PAID, PAID], bin: [] });
});

it('a Loan payment whose Undo is kept waits, with the Entry ticked beside it', async () => {
  const power = testEntry({
    id: 'p1' as EntryId,
    title: 'Power',
    occurredOn: '2026-12-04' as CivilDate,
  });
  const { app } = await undoKept(payNow, (one) => {
    opened = one;
  });
  await app.meanwhile(entrySeed([power]));
  const rows = () => app.query('SELECT * FROM entries ORDER BY id');
  const powerRow = () => app.query("SELECT * FROM entries WHERE id = 'p1'");
  const before = await rows();
  const powerBefore = await powerRow();
  await app.go('/entries');
  await tick(app, 'Payment: Car loan');
  await tick(app, 'Power');
  const box = (name: string) => screen.getByRole('checkbox', { name: `Select ${name}` });
  await press(app, 'Delete');
  expect(toasts()).toContain('1 change not saved. Retrying…');
  expect(app.unsaved()).toBe(1);
  expect(await rows()).toEqual(before);
  expect(await binned(app)).toEqual([]);
  expect(box('Payment: Car loan')).toBeChecked();
  expect(box('Power')).toBeChecked();

  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await powerRow()).toEqual(powerBefore);
  expect(await binned(app)).toEqual([]);
  await app.settle();
  // The Undo took the paid row away, so only the ordinary Entry is left to delete.
  expect(screen.queryByRole('checkbox', { name: 'Select Payment: Car loan' })).toBeNull();
  expect(box('Power')).toBeChecked();
  await press(app, 'Delete');
  expect(toasts().join()).toContain('Deleted 1 entry.');
  expect(await powerRow()).toEqual([]);
  expect(await binned(app)).toHaveLength(1);
  expect(await payments(app)).toEqual(NOTHING_PAID);
});

it('an edit that waits holds the bulk action too', async () => {
  const app = await openKeptApp('/entries', [
    savings,
    ...entrySeed([testEntry({ id: 'w1' as EntryId, title: 'Rent' })]),
  ]);
  opened = app;
  await app.go('/entries/w1');
  const amount = await screen.findByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '99');
  app.refuse();
  await press(app, 'Save');
  await app.go('/entries');
  await tick(app);
  await press(app, 'Delete');
  expect(toasts()).toContain('1 change not saved. Retrying…');
  expect(app.unsaved()).toBe(1);
  expect((await stored(app)).bin).toEqual([]);
});
