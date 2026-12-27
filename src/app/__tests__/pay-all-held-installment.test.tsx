/** Pay all due and Auto-pay while a payment of an Installment is kept: its Loan is left alone. */
import type { Statement } from '@/db';
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { HOME_BOOK_ID, utcMillis } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import { button, inEditor, type KeptApp, press } from './helpers/kept-editor';
import { setDate, startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** A second Loan with its first Installment (j2) due on the same day as i2. */
const SECOND = installmentLoanSeed('l2', HOME_BOOK_ID, 'j');
/** The next Installment is due too. */
const dueToo = (id: string): Statement => ({
  sql: `UPDATE entries SET due_on = '2026-12-08', occurred_on = '2026-12-08' WHERE id = '${id}'`,
});

async function open(more: readonly Statement[]) {
  const app = await openKeptApp('/entries', [...installmentLoanSeed(), ...more]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

/** Leaves the dialog and goes to the Scheduled page. */
async function toScheduled(app: KeptApp, leave: HTMLElement) {
  expect(app.unsaved()).toBe(1);
  await app.user.click(leave);
  await app.settle();
  // Presses rest for a moment after a dialog went.
  await new Promise((done) => setTimeout(done, 600));
  await app.go('/entries/scheduled');
  await app.settle();
  return app;
}

/** Mark paid on i2 (250.00, due 5 Dec) from Cash on 7 Dec while storage fails; then the editor is closed. */
async function markPaidKept(more: readonly Statement[] = []) {
  const app = await open(more);
  await app.go('/entries/i2');
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  await app.settle();
  await app.user.click(inEditor().getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /Cash/ }));
  setDate(dialog, '2026-12-07');
  app.refuse();
  await press(app, 'Mark paid');
  return toScheduled(app, button('Close'));
}

/** Record payment of `amount` on the Loan page while storage fails; then the dialog is closed. */
async function recordKept(amount: string, more: readonly Statement[] = []) {
  const app = await open(more);
  await app.go('/plan/loans/l1');
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  const field = await dialog.findByLabelText('Amount');
  await app.user.clear(field);
  await app.user.type(field, amount);
  app.refuse();
  await app.user.click(dialog.getByRole('button', { name: 'Pay' }));
  await app.settle();
  return toScheduled(app, dialog.getByRole('button', { name: 'Cancel' }));
}

async function payAll(app: KeptApp) {
  await app.user.click(await screen.findByRole('button', { name: /^Pay all due/ }));
  await app.settle();
}

const rowsOf = (app: KeptApp, loan: string, status: 'posted' | 'scheduled') =>
  app.query<{ amount: number; day: string }>(
    `SELECT amount, occurred_on AS day FROM entries WHERE loan_id = '${loan}'
     AND status = '${status}' AND kind != 'loan-principal' ORDER BY amount`,
  );

const paid = async (app: KeptApp, loan = 'l1') =>
  (await rowsOf(app, loan, 'posted')).map((row) => row.amount);

/** What was borrowed (1,000.00) is what was paid and what is planned. */
async function expectPlanAddsUp(app: KeptApp) {
  const rows = [...(await rowsOf(app, 'l1', 'posted')), ...(await rowsOf(app, 'l1', 'scheduled'))];
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(100000);
}

const notPaid = (count: number) => `Paid 0 entries. ${String(count)} could not be paid.`;
/** As it was marked in the editor: Pay all due would have dated it today. */
const MARKED = [{ amount: 25000, day: '2026-12-07' }];

describe('Pay all due while Mark paid from the editor is kept', () => {
  it('storage works again: what the editor said is stored, once', async () => {
    const app = await markPaidKept();
    app.work();
    await payAll(app);
    expect(await screen.findByText(notPaid(1))).toBeVisible();
    expect(await paid(app)).toEqual([]);
    await app.retry();
    expect(await rowsOf(app, 'l1', 'posted')).toEqual(MARKED);
    await expectPlanAddsUp(app);
  });

  it('storage still fails: no second payment is kept', async () => {
    const app = await markPaidKept();
    await payAll(app);
    expect(app.unsaved()).toBe(1);
    await app.mend();
    expect(await rowsOf(app, 'l1', 'posted')).toEqual(MARKED);
    await expectPlanAddsUp(app);
  });
});

describe('Pay all due while Record payment is kept', () => {
  it('less than planned: the next Installment waits for it, and a second press pays that one', async () => {
    const app = await recordKept('50', [dueToo('i3')]);
    app.work();
    await payAll(app);
    expect(await screen.findByText(notPaid(2))).toBeVisible();
    expect(await paid(app)).toEqual([]);
    await app.retry();
    expect(await paid(app)).toEqual([5000]);
    await payAll(app);
    expect((await paid(app)).slice(0, 2)).toEqual([5000, 25000]);
    await expectPlanAddsUp(app);
  });

  it('more than planned: it is not refused after the next Installment', async () => {
    // With 250.00 paid first, 900.00 would be more than what is left.
    const app = await recordKept('900', [dueToo('i3')]);
    app.work();
    await payAll(app);
    expect(await paid(app)).toEqual([]);
    await app.retry();
    expect(await paid(app)).toEqual([90000]);
    await expectPlanAddsUp(app);
  });
});

it('another Loan is paid in every pass, and the held one is counted as not paid', async () => {
  const app = await markPaidKept([...SECOND, dueToo('j3')]);
  // Only the kept payment fails still: the Save Tracker tries it again after each write.
  app.refuseOnly('l1');
  await payAll(app);
  expect(await screen.findByText('Paid 2 entries. 1 could not be paid.')).toBeVisible();
  expect(await paid(app, 'l2')).toEqual([25000, 25000]);
  expect(app.unsaved()).toBe(1);
  await app.mend();
  expect(await rowsOf(app, 'l1', 'posted')).toEqual(MARKED);
  await expectPlanAddsUp(app);
});

it('Auto-pay leaves it alone too, and pays the other Loan', async () => {
  const app = await markPaidKept(SECOND);
  await app.meanwhile([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
  app.refuseOnly('l1');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await app.settle();
  await app.settle();
  expect(await paid(app, 'l2')).toEqual([25000]);
  expect(app.unsaved()).toBe(1);
  await app.mend();
  expect(await rowsOf(app, 'l1', 'posted')).toEqual(MARKED);
  await expectPlanAddsUp(app);
});
