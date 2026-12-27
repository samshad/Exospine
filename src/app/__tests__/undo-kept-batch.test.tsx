/** Pay all due holds its bills from the press, and so does its Undo (#700). */
import { heldEntries } from '@/components/domain/held-entries';
import { entrySeed } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { press, rent } from './helpers/kept-bulk';
import { editor, startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const held = (id: string) => heldEntries.holdsAny([id as EntryId]);

it('its write is kept: an editor of a bill waits, and a second press writes nothing', async () => {
  const app = await openKeptApp('/entries/scheduled', entrySeed([rent]));
  opened = app;
  await screen.findByRole('button', { name: 'Pay all due' });
  app.refuse();
  await press(app, 'Pay all due');
  expect(app.unsaved()).toBe(1);
  // Storage works again, but what was kept was not tried yet.
  app.work();
  await press(app, 'Pay all due');
  expect(app.unsaved()).toBe(1);
  expect(await app.query('SELECT status FROM entries')).toEqual([{ status: 'scheduled' }]);
  await app.go('/entries/w1');
  const dialog = within(await editor('Edit entry'));
  await dialog.findByLabelText('Amount');
  await app.settle();
  expect(dialog.getByText(KEPT_LINE)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await app.mend();
  expect(held('w1')).toBe(false);
});

it('its Undo holds a bill at once, while a payment of a Loan is still being taken back', async () => {
  const app = await openKeptApp('/entries/scheduled', [
    ...installmentLoanSeed(),
    ...entrySeed([rent]),
  ]);
  opened = app;
  await press(app, 'Pay all due');
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  const refuse = app.holdThenFail();
  await app.user.click(undo);
  await app.settle();
  expect(held('w1')).toBe(true);
  refuse();
  await app.settle();
  expect(held('w1')).toBe(true);
  await app.mend();
  expect(held('w1')).toBe(false);
});
