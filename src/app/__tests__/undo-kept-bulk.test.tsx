/** A bulk action in the list on an Entry whose Undo of its payment is kept (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { keepUndo, moveToSavings, openBulk, press, stored, tick, WAITS } from './helpers/kept-bulk';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** Rent is paid, its Undo is kept, and Rent is ticked in the Entries list. */
async function ticked() {
  const app = await openBulk();
  opened = app;
  await keepUndo(app);
  await app.go('/entries');
  await tick(app);
  return app;
}

it('a bulk delete does not keep the payment the person took back', async () => {
  const app = await ticked();
  await press(app, 'Delete');
  await app.mend();
  await app.retry();
  const { rows, bin } = await stored(app);
  expect([...rows, ...bin]).toMatchObject([WAITS]);
});

it('a bulk move does not make the Entry paid again', async () => {
  const app = await ticked();
  await moveToSavings(app);
  await app.mend();
  await app.retry();
  expect((await stored(app)).rows).toMatchObject([WAITS]);
});

it('a bulk move does not say it moved an Entry that stays where it was', async () => {
  const app = await ticked();
  // Storage works again, but the Undo was not tried yet: nothing is written meanwhile.
  app.work();
  await moveToSavings(app);
  expect(screen.queryByText('1 moved to Savings.')).toBeNull();
  await app.retry();
  expect((await stored(app)).rows).toMatchObject([WAITS]);
});
