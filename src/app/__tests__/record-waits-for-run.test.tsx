/**
 * Record payment while a payment of the same Loan from Pay all due or Auto-pay is kept (#690), and
 * that the Loan is free again on every way such a payment ends.
 */
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import type { Statement } from '@/db';
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { HOME_BOOK_ID, type LoanId, utcMillis } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import type { KeptApp } from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

type Run = (app: KeptApp) => Promise<void>;

/** Each run is started after `before`, which says how storage behaves for it. */
const RUNS = {
  'Pay all due': async (app: KeptApp, before: () => void) => {
    await app.go('/entries/scheduled');
    await app.settle();
    const payAll = await screen.findByRole('button', { name: /^Pay all due/ });
    before();
    await app.user.click(payAll);
    await app.settle();
  },
  'Auto-pay': async (app: KeptApp, before: () => void) => {
    await app.meanwhile([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
    before();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await app.settle();
    await app.settle();
  },
};
const EVERY_RUN = ['Pay all due', 'Auto-pay'] as const;

async function open(more: readonly Statement[] = []) {
  const app = await openKeptApp('/entries', [...installmentLoanSeed(), ...more]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

/** Record payment of `amount` on a Loan's page, filled in but not pressed. */
async function recordPayment(app: KeptApp, amount = '250', loan = 'l1') {
  await app.go(`/plan/loans/${loan}`);
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  const field = await dialog.findByLabelText('Amount');
  await app.user.clear(field);
  await app.user.type(field, amount);
  await app.settle();
  return dialog.getByRole('button', { name: 'Pay' });
}

const held = (loan = 'l1') => heldLoanActions.holdsAny([`pay:${loan as LoanId}`]);

const paid = async (app: KeptApp, loan = 'l1') =>
  (
    await app.query<{ amount: number }>(
      `SELECT amount FROM entries WHERE loan_id = '${loan}' AND status = 'posted'
       AND kind != 'loan-principal'`,
    )
  ).map((row) => row.amount);

/** A run whose payment of l1 the Save Tracker keeps, and the dialog that waits for it. */
async function kept(run: Run, more: readonly Statement[] = [], amount = '250') {
  const app = await open(more);
  await run(app);
  expect(app.unsaved()).toBe(1);
  const pay = await recordPayment(app, amount);
  expect(pay).toBeDisabled();
  return { app, pay };
}

const keptBy = (name: keyof typeof RUNS) => (app: KeptApp) => RUNS[name](app, app.refuse);

it.each(EVERY_RUN)('waits while %s is kept, and pays again once it is saved', async (name) => {
  const { app, pay } = await kept(keptBy(name));
  await app.mend();
  expect(await paid(app)).toEqual([25000]);
  expect(held()).toBe(false);
  expect(pay).toBeEnabled();
});

it('is free again when the kept payment is refused', async () => {
  // Another device leaves less borrowed than the payment: it is refused at its next try.
  const { app } = await kept(keptBy('Pay all due'), [], '50');
  await app.meanwhile([
    { sql: "UPDATE entries SET amount = 10000, updated_at = updated_at + 1 WHERE id = 'i1'" },
  ]);
  await app.mend();
  expect(await paid(app)).toEqual([]);
  expect(held()).toBe(false);
  expect(screen.getByRole('button', { name: 'Pay' })).toBeEnabled();
});

/** The two ways the app itself drops a kept save. */
const DROPS = EVERY_RUN.flatMap((name) => [[name, 'stop'] as const, [name, 'reset'] as const]);

it.each(DROPS)('is free again when the payment kept by %s is given up (%s)', async (name, drop) => {
  const { app } = await kept(keptBy(name));
  app.work();
  app[drop]();
  await app.settle();
  expect(await paid(app)).toEqual([]);
  expect(held()).toBe(false);
});

it.each(EVERY_RUN)('is free when %s saves at once', async (name) => {
  const app = await open();
  await RUNS[name](app, () => undefined);
  expect(await paid(app)).toEqual([25000]);
  expect(held()).toBe(false);
  if (name === 'Pay all due') expect(screen.getByText(/^Paid 1 entry/)).toBeVisible();
  expect(await recordPayment(app)).toBeEnabled();
});

it.each(EVERY_RUN)('is free when %s cannot check what it saved', async (name) => {
  const app = await open();
  await RUNS[name](app, () => {
    app.failNext(3);
  });
  // The check is tried three times, 500 ms and 1 s apart.
  await act(() => new Promise<void>((done) => setTimeout(done, 1_700)));
  // A checked payment would be counted: this run could not check it, so it claims none.
  expect(screen.queryByText(/^Paid 1 entry/)).toBeNull();
  expect(await paid(app)).toEqual([25000]);
  expect(app.unsaved()).toBe(0);
  expect(held()).toBe(false);
  expect(await recordPayment(app)).toBeEnabled();
});

/** A second Loan with its first Installment (j2) due on the same day as i2, which is paid first. */
const SECOND = installmentLoanSeed('l2', HOME_BOOK_ID, 'j');

it('holds no other Loan when the run ends early at a kept payment', async () => {
  const app = await open(SECOND);
  await RUNS['Pay all due'](app, () => {
    app.refuseOnly('l1');
  });
  expect(app.unsaved()).toBe(1);
  expect(await paid(app, 'l2')).toEqual([]);
  expect([held('l1'), held('l2')]).toEqual([true, false]);
  expect(await recordPayment(app, '250', 'l2')).toBeEnabled();
});

it('holds no Loan when the run ends early at a payment it cannot plan', async () => {
  const app = await open(SECOND);
  await RUNS['Pay all due'](app, () => {
    app.failNext(1, 'FROM loans WHERE id = ?');
  });
  expect([await paid(app, 'l1'), await paid(app, 'l2')]).toEqual([[], []]);
  expect([held('l1'), held('l2')]).toEqual([false, false]);
  expect(await recordPayment(app)).toBeEnabled();
});

it.each(EVERY_RUN)('%s does not block itself: two due Installments are both paid', async (name) => {
  const app = await open([
    {
      sql: "UPDATE entries SET due_on = '2026-12-08', occurred_on = '2026-12-08' WHERE id = 'i3'",
    },
  ]);
  await RUNS[name](app, () => undefined);
  await app.settle();
  expect(await paid(app)).toEqual([25000, 25000]);
  expect(held()).toBe(false);
});
