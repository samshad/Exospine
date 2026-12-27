/** A payment whose Undo is kept, and the bulk actions on its Entry (#700). */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;

/** Rent waits to be paid. */
export const rent = testEntry({
  id: 'w1' as EntryId,
  title: 'Rent',
  status: 'scheduled',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: '2026-12-05' as CivilDate,
  scheduleKind: 'upcoming',
});

export const WAITS = { status: 'scheduled', occurred_on: '2026-12-05', due_on: '2026-12-05' };

export const savings = accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' }));

export const openBulk = (extra: Parameters<typeof entrySeed>[0] = [rent]) =>
  openKeptApp('/entries/scheduled', [savings, ...entrySeed(extra)]);

/** The first waiting row is marked paid and saved; its Undo is not pressed yet. */
export async function paid(app: App) {
  await app.user.click(await screen.findByRole('button', { name: /Mark paid|Pay now/ }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  return undo;
}

/** Paid, then its Undo is pressed while storage refuses, so it is kept. */
export async function keepUndo(app: App) {
  const undo = await paid(app);
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
}

export async function tick(app: App, name = 'Rent') {
  await app.user.click(await screen.findByRole('checkbox', { name: `Select ${name}` }));
}

export async function press(app: App, name: string) {
  await app.user.click(await screen.findByRole('button', { name }));
  await app.settle();
}

/** What is stored: the Entries, and what Recently Deleted keeps. */
export async function stored(app: App) {
  const rows = await app.query(
    'SELECT status, occurred_on, due_on, account_id FROM entries ORDER BY id',
  );
  const bin = await app.query<{ rows: string }>('SELECT rows_json AS rows FROM recently_deleted');
  return {
    rows,
    bin: bin.flatMap(({ rows: json }) =>
      (JSON.parse(json) as { rows: Record<string, unknown>[] }).rows.map(
        ({ status, occurred_on, due_on }) => ({ status, occurred_on, due_on }),
      ),
    ),
  };
}

/** "Account" in the Selection bar, with Savings picked; its Move is not pressed yet. */
export async function pickSavings(app: App) {
  await app.user.click(await screen.findByRole('button', { name: 'Account' }));
  // While a ticked Entry is held the dialog does not open.
  if (screen.queryByRole('dialog') === null) return false;
  const dialog = within(await screen.findByRole('dialog'));
  await app.user.click(dialog.getByRole('combobox', { name: 'Account' }));
  await app.user.click(screen.getByRole('option', { name: 'Savings · CAD' }));
  return true;
}

export async function moveToSavings(app: App) {
  if (!(await pickSavings(app))) return;
  await press(app, 'Move');
}

/** The texts of the toasts on screen; the save banner is no toast. */
export const toasts = () =>
  [...document.querySelectorAll('[data-sonner-toast]')].map((one) => one.textContent);
