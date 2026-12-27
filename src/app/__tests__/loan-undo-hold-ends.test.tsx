/**
 * The kept Undo of a Loan payment holds the "Pay loan" dialog and the row's editor until it is
 * saved, refused or given up; after each end both work again (#700).
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  binned,
  fillPayment,
  type KeptApp,
  NOTHING_PAID,
  paid,
  payments,
  payNow,
  press,
  recordPayment,
  undoKept,
} from './helpers/kept-loan-undo';
import { INSTALLMENTS } from './helpers/loan-action-app';
import { ONBOARDED } from './helpers/render-app';
import { editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

let opened: KeptApp | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});
const keep = (app: KeptApp) => {
  opened = app;
};

const payButton = async (app: KeptApp) =>
  (await fillPayment(app)).getByRole('button', { name: 'Pay' });

/** The editor of the row `id` and its `button`: Save on a paid row, Delete on either. */
async function rowEditor(app: KeptApp, id: string, button: 'Save' | 'Delete') {
  await app.go(`/entries/${id}`);
  const dialog = within(await editor('Edit entry'));
  return { dialog, button: dialog.getByRole('button', { name: button }) };
}

/** "Pay loan" and `button` of the editor of `id` are off; the editor is left open. */
async function bothOff(app: KeptApp, id: string, button: 'Save' | 'Delete') {
  expect(await payButton(app)).toBeDisabled();
  await app.user.keyboard('{Escape}');
  await app.settle();
  const row = await rowEditor(app, id, button);
  expect(row.button).toBeDisabled();
  return row;
}

/** A Delete in the editor of `i2`, the Installment that waits again, is stored. */
async function deletesInstallment(app: KeptApp) {
  const row = await rowEditor(app, 'i2', 'Delete');
  await waitFor(() => {
    expect(row.button).toBeEnabled();
  });
  await app.user.click(row.button);
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual(NOTHING_PAID.slice(1));
  expect(await binned(app)).toEqual([{ item_id: 'i2' }]);
}

/** A new title, saved in the open editor of the paid row `id`, is stored. */
async function savesTitle(app: KeptApp, row: Awaited<ReturnType<typeof rowEditor>>, id: string) {
  await waitFor(() => {
    expect(row.button).toBeEnabled();
  });
  const title = row.dialog.getByLabelText('Title (optional)');
  await app.user.clear(title);
  await app.user.type(title, 'office');
  await app.user.click(row.button);
  await app.settle();
  expect(await app.query(`SELECT title FROM entries WHERE id = '${id}'`)).toEqual([
    { title: 'office' },
  ]);
}

/** A payment from "Pay loan" is stored, and the Loan's rows are then `rows`. */
async function paysInDialog(app: KeptApp, rows: readonly object[]) {
  const button = await payButton(app);
  expect(button).toBeEnabled();
  await app.user.click(button);
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual(rows);
}

describe.each([
  ['Record payment', recordPayment],
  ['Pay now', payNow],
] as const)('the kept Undo of %s', (_way, pay) => {
  // While the Undo is kept only the paid row exists. The Undo takes it away and puts back `i2`, the
  // Installment that was paid: that is the row to press afterwards. It has no Save, so Delete.
  it('saved: the editor of its row deletes again', async () => {
    const { app, paidId } = await undoKept(pay, keep);
    await bothOff(app, paidId, 'Delete');
    await app.go('/plan/loans/l1');
    await app.mend();
    expect(app.unsaved()).toBe(0);
    expect(await payments(app)).toEqual(NOTHING_PAID);
    await deletesInstallment(app);
  });

  it('refused: the editor of the paid row and "Pay loan" work again', async () => {
    const { app, paidId } = await undoKept(pay, keep);
    const row = await bothOff(app, paidId, 'Save');
    // Another tab changes the paid row, so the Undo no longer fits it.
    await app.meanwhile([
      { sql: 'UPDATE entries SET updated_at = updated_at + 1 WHERE id = ?', params: [paidId] },
    ]);
    await app.mend();
    expect(app.unsaved()).toBe(0);
    expect(await payments(app)).toEqual([paid, ...NOTHING_PAID.slice(1)]);
    await savesTitle(app, row, paidId);
    await paysInDialog(app, [paid, paid, ...NOTHING_PAID.slice(2)]);
    expect(await binned(app)).toEqual([]);
  });

  it('given up with "Clear This Device": the same rows are free again', async () => {
    const { app, paidId } = await undoKept(pay, keep);
    await bothOff(app, paidId, 'Delete');
    app.work();
    await app.go('/settings');
    await press(app, 'Clear This Device');
    await app.user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
    await press(app, 'Clear This Device');
    await screen.findByRole('heading', { name: /Welcome to Exospine/i });
    expect(app.unsaved()).toBe(0);
    // Clear wipes the Loan. The same seed again, with the same ids, shows that nothing is still held
    // under them: no press could show that on an empty app.
    await app.meanwhile([...ONBOARDED, ...INSTALLMENTS]);
    await app.lookAgain();
    await deletesInstallment(app);
    await paysInDialog(app, [paid, ...NOTHING_PAID.slice(2)]);
    expect(await binned(app)).toEqual([{ item_id: 'i2' }]);
  });
});
