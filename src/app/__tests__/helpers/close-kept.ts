/** An Account whose close was saved and whose Undo is kept, because storage refuses (#700). */
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';
import { editor } from './schedule-app';

const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));

const CHQ = 'chq' as AccountId;
const WAITS = {
  status: 'scheduled',
  scheduleKind: 'upcoming',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: '2026-12-05' as CivilDate,
} as const;

/** Rent moves to Cash with the close; Gift is stopped. */
const rent = testEntry({ id: 'rent' as EntryId, title: 'Rent', accountId: CHQ, ...WAITS });
const gift = testEntry({ id: 'gift' as EntryId, title: 'Gift', accountId: CHQ, ...WAITS });
/** From Chequing to Savings; its half on Chequing moves to Cash. */
const topUp = testTransfer('tr', CHQ, 'sav' as AccountId, {
  ...WAITS,
  title: 'Top up',
});

export type ClosedApp = Awaited<ReturnType<typeof closeAccount>>;

export interface CloseOptions {
  /** The Transfer waits on Chequing instead of Rent and Gift. */
  transfer?: boolean;
  /** The rows of the dialog answered with Stop. */
  stop?: readonly string[];
}

/** Chequing is closed and that is saved; Undo is not pressed yet. */
export async function closeAccount({
  transfer = false,
  stop = transfer ? [] : ['Gift'],
}: CloseOptions = {}) {
  const app = await openKeptApp('/accounts/chq', [
    account('chq', 'Chequing'),
    account('sav', 'Savings'),
    ...entrySeed(transfer ? topUp : [rent, gift]),
  ]);
  await app.user.click(await screen.findByRole('button', { name: 'Close' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' }));
  for (const name of stop) {
    await app.user.click(dialog.getByRole('combobox', { name }));
    await app.user.click(await screen.findByRole('option', { name: 'Stop' }));
  }
  await app.user.click(dialog.getByRole('button', { name: 'Close' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  return { ...app, undo };
}

/** The same, then Undo is pressed while storage refuses. */
export async function keepCloseUndo(options?: CloseOptions) {
  const app = await closeAccount(options);
  app.refuse();
  await app.user.click(app.undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  return app;
}

/** What is stored of the Account, its Entries and Recently Deleted. */
export async function stored(app: Pick<ClosedApp, 'query'>) {
  const [chequing] = await app.query<{ v: number }>(
    "SELECT is_closed AS v FROM accounts WHERE id = 'chq'",
  );
  const entries = await app.query<{ id: string; account_id: string; status: string; t: string }>(
    'SELECT id, account_id, status, title AS t FROM entries ORDER BY id',
  );
  const bin = await app.query<{ title: string; rows: string }>(
    'SELECT title, rows_json AS rows FROM recently_deleted ORDER BY title',
  );
  return {
    open: chequing?.v === 0,
    entries: entries.map((row) => [row.id, row.account_id, row.status, row.t].join(' ')),
    bin: bin.map(({ title, rows }) => {
      // A Budget, say, has no rows of its own.
      const [first] = (JSON.parse(rows) as { rows?: { account_id: string }[] }).rows ?? [];
      return `${title} on ${first?.account_id ?? '?'}`;
    }),
  };
}

export async function openEntry(app: ClosedApp, id: string) {
  await app.go(`/entries/${id}`);
  const dialog = within(await editor('Edit entry'));
  await dialog.findByLabelText('Amount');
  await app.settle();
  return dialog;
}

export const toasts = () =>
  [...document.querySelectorAll('[data-sonner-toast]')].map((one) => one.textContent);
