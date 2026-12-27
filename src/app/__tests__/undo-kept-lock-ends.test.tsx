/** Every other way the write of a kept Undo ends: nothing stays locked until a reload (#700). */
import { heldEntries } from '@/components/domain/held-entries';
import { entrySeed } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { keepUndo, openBulk, paid, press, rent, stored, WAITS } from './helpers/kept-bulk';
import { installmentLoanSeed } from './helpers/installment-seed';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const held = (id: string) => heldEntries.holdsAny([id as EntryId]);

it('the answer of the Undo is lost: free once the next try is through, and undone once', async () => {
  const app = await openBulk();
  opened = app;
  const undo = await paid(app);
  app.loseAnswer();
  await app.user.click(undo);
  await app.settle();
  expect(held('w1')).toBe(true);
  await app.retry();
  expect(held('w1')).toBe(false);
  expect((await stored(app)).rows).toMatchObject([WAITS]);
});

it('the Undo is refused at the press, as the Entry changed since: free at once', async () => {
  const app = await openBulk();
  opened = app;
  const undo = await paid(app);
  await app.meanwhile([{ sql: "UPDATE entries SET title = 'x', updated_at = updated_at + 1" }]);
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(held('w1')).toBe(false);
});

it('what this device kept is cleared away: free', async () => {
  const app = await openBulk();
  opened = app;
  await keepUndo(app);
  app.reset();
  await app.settle();
  expect(held('w1')).toBe(false);
});

it('Pay all due with a Loan: its payment is taken back first, then the bill waits and is freed', async () => {
  const app = await openKeptApp('/entries/scheduled', [
    ...installmentLoanSeed(),
    ...entrySeed([rent]),
  ]);
  opened = app;
  await press(app, 'Pay all due');
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  // Both writes are kept, each on its own.
  expect(app.unsaved()).toBe(2);
  expect(held('w1')).toBe(true);
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(held('w1')).toBe(false);
  expect(await app.query("SELECT id FROM entries WHERE status = 'posted' AND id <> 'i1'")).toEqual(
    [],
  );
});
