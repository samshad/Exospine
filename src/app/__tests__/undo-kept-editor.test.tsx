/** An Entry changed in the editor while the Undo of its payment is kept (#700). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { editor, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const rent = testEntry({
  id: 'w1' as EntryId,
  title: 'Rent',
  status: 'scheduled',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: '2026-12-05' as CivilDate,
  scheduleKind: 'upcoming',
});

const WAITS = { status: 'scheduled', occurred_on: '2026-12-05', due_on: '2026-12-05' };

/** Paid from the list, then Undo while storage refuses; the editor of the Entry is open. */
async function undoKept() {
  const app = await openKeptApp('/entries/scheduled', entrySeed([rent]));
  await app.user.click(await screen.findByRole('button', { name: /Mark paid|Pay now/ }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  await app.go('/entries/w1');
  const dialog = await editor('Edit entry');
  const stored = () => app.query('SELECT status, occurred_on, due_on FROM entries');
  return { ...app, dialog, stored };
}

it('the control: the kept Undo alone brings the waiting Entry back', async () => {
  const app = await undoKept();
  await app.mend();
  expect(await app.stored()).toEqual([WAITS]);
});

it('a title saved while the Undo is kept leaves the Entry as the Undo made it', async () => {
  const app = await undoKept();
  const title = await within(app.dialog).findByLabelText('Title (optional)');
  await app.user.type(title, ' office');
  await app.user.click(within(app.dialog).getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.mend();
  expect(await app.stored()).toEqual([WAITS]);
});

it('a Delete taken back after a kept Undo does not make the Entry paid again', async () => {
  const app = await undoKept();
  await app.user.click(within(app.dialog).getByRole('button', { name: 'Delete' }));
  await app.settle();
  await app.mend();
  if ((await app.stored()).length === 0) {
    const [bin] = await app.query<{ rows: string }>(
      'SELECT rows_json AS rows FROM recently_deleted',
    );
    expect(bin?.rows).toContain('"status":"scheduled"');
  }
});
