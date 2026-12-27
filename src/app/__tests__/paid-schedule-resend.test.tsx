/** #700: a paid Subscription saved again stays one row, also when the save is kept or its answer is lost. */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { inEditor, type KeptApp, press, queryEditor, typeAmount } from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const PAID = testEntry({
  id: 'p1' as EntryId,
  title: 'Rent',
  status: 'posted',
  occurredOn: '2026-12-05' as CivilDate,
  scheduleKind: 'subscription',
  repeatEvery: 1,
  repeatUnit: 'monthly',
});

const stored = (app: KeptApp) =>
  app.query('SELECT id, amount, status, due_on, series_id, next_occurrence_created FROM entries');
const ONE_ROW = [
  {
    id: 'p1',
    amount: 2000,
    status: 'posted',
    due_on: null,
    series_id: null,
    next_occurrence_created: 0,
  },
];

/** The paid Subscription `p1` in its editor, with a new amount typed. */
async function changed() {
  const app = await openKeptApp('/entries', entrySeed([PAID]));
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go('/entries/p1');
  await screen.findByRole('dialog', { name: 'Edit entry' });
  await inEditor().findByLabelText('Amount');
  await app.settle();
  await typeAmount(app, '20');
  return app;
}

it('writes one row when the save was kept first', async () => {
  const app = await changed();
  app.refuse();
  await press(app);
  await app.mend();
  await app.retry();
  expect(queryEditor()).toBeNull();
  expect(await stored(app)).toEqual(ONE_ROW);
  expect(app.unsaved()).toBe(0);
});

it('writes one row when the answer was lost and it is sent again', async () => {
  const app = await changed();
  app.loseAnswer();
  await press(app);
  await app.retry();
  expect(queryEditor()).toBeNull();
  expect(await stored(app)).toEqual(ONE_ROW);
  expect(app.unsaved()).toBe(0);
});

it('writes one row when it is opened and saved again', async () => {
  const app = await changed();
  await press(app);
  expect(queryEditor()).toBeNull();
  await app.go('/entries/p1');
  await screen.findByRole('dialog', { name: 'Edit entry' });
  await app.settle();
  await typeAmount(app, '20');
  await press(app);
  expect(await stored(app)).toEqual(ONE_ROW);
});
