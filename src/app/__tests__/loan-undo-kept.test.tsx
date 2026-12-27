/** A Loan payment's Entry changed while the Undo of the payment is kept (#700). */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { expectKept, openKeptApp } from './helpers/kept-app';
import { INSTALLMENTS } from './helpers/loan-action-app';
import { editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
type App = Awaited<ReturnType<typeof openKeptApp>>;

let opened: App | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const press = async (app: App, name: string | RegExp) => {
  const [button] = await screen.findAllByRole('button', { name });
  if (button !== undefined) await app.user.click(button);
};

async function recordPayment(app: App) {
  await app.go('/plan/loans/l1');
  await press(app, 'Record Payment');
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  await app.user.type(await dialog.findByLabelText('Amount'), '250');
  await app.user.click(dialog.getByRole('button', { name: 'Pay' }));
  await app.settle();
}

/** Every Loan payment call that offers an Undo. */
const WAYS: readonly (readonly [string, (app: App) => Promise<void>])[] = [
  [
    'Pay now',
    async (app) => {
      await app.go('/entries/scheduled');
      await press(app, 'Pay now');
    },
  ],
  [
    'Mark paid',
    async (app) => {
      await app.go('/entries/i2');
      const dialog = await editor('Edit entry');
      await app.user.click(await within(dialog).findByRole('combobox', { name: 'Account' }));
      await app.user.click(await screen.findByRole('option', { name: /Cash/ }));
      await app.settle();
      await app.user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    },
  ],
  [
    'Pay all due',
    async (app) => {
      await app.go('/entries/scheduled');
      await press(app, /Pay all due/);
    },
  ],
  ['Record payment', recordPayment],
];

/** The Loan's payments: paid ones, then waiting ones by date. */
const payments = (app: App) =>
  app.query(
    `SELECT status, amount, due_on FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'
      ORDER BY status, due_on`,
  );
const waits = (due_on: string, amount = 25000) => ({ status: 'scheduled', amount, due_on });
const NOTHING_PAID = [
  waits('2026-12-05'),
  waits('2027-01-05'),
  waits('2027-02-05'),
  waits('2027-03-05', 20000),
];
const binned = (app: App) => app.query('SELECT item_id FROM recently_deleted');

/** Paid by `pay`, then Undo while storage refuses. */
async function undoKept(pay: (app: App) => Promise<void>) {
  const app = await openKeptApp('/plan/loans/l1', INSTALLMENTS);
  opened = app;
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  await pay(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  const [paid] = await app.query<{ id: string }>(
    "SELECT id FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment' AND status = 'posted'",
  );
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  return { app, paidId: paid?.id ?? '' };
}

async function openPaid(pay: (app: App) => Promise<void>) {
  const { app, paidId } = await undoKept(pay);
  await app.go(`/entries/${paidId}`);
  return { app, dialog: await editor('Edit entry') };
}

async function deleteWhileKept(pay: (app: App) => Promise<void>) {
  const { app, dialog } = await openPaid(pay);
  await app.user.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await app.settle();
  await app.mend();
  return app;
}

it.each(WAYS)('%s, control: the kept Undo alone leaves nothing paid', async (_way, pay) => {
  const { app } = await undoKept(pay);
  await app.mend();
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await binned(app)).toEqual([]);
});

it.each(WAYS)('%s: a title saved while the Undo is kept changes no payment', async (_way, pay) => {
  const { app, dialog } = await openPaid(pay);
  await app.user.type(await within(dialog).findByLabelText('Title (optional)'), ' office');
  await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.mend();
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await binned(app)).toEqual([]);
});

it.each(WAYS)('%s: a Delete while the Undo is kept bins no undone payment', async (_way, pay) => {
  const app = await deleteWhileKept(pay);
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await binned(app)).toEqual([]);
});

it('Restore of that bin item does not bring the undone payment back', async () => {
  const app = await deleteWhileKept(WAYS[0]?.[1] ?? recordPayment);
  await app.go('/settings/recently-deleted');
  await act(() => new Promise<void>((done) => setTimeout(done, 300)));
  const [restore] = screen.queryAllByRole('button', { name: /^Restore/ });
  if (restore !== undefined) await app.user.click(restore);
  await app.settle();
  expect(await payments(app)).toEqual(NOTHING_PAID);
});

it('Record payment waits while the Undo is kept, and Pay all due pays the Loan after it', async () => {
  const { app } = await undoKept(WAYS[0]?.[1] ?? recordPayment);
  await recordPayment(app);
  await expectKept('Pay loan', 'Pay');
  await app.mend();
  expect(await payments(app)).toEqual(NOTHING_PAID);
  await app.go('/entries/scheduled');
  await press(app, /Pay all due/);
  await app.settle();
  expect(await payments(app)).toEqual([
    { status: 'posted', amount: 25000, due_on: null },
    ...NOTHING_PAID.slice(1),
  ]);
});
