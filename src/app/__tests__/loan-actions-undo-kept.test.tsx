/** Forgive, Respread and Edit of the Loan while the Undo of a Loan payment is kept (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  binned,
  type KeptApp,
  NOTHING_PAID,
  payments,
  payNow,
  press,
  recordPayment,
  undoKept,
  waits,
} from './helpers/kept-loan-undo';
import { startClock } from './helpers/schedule-app';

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

/** Every row of the Loan but its Principal: the plan, and nothing forgiven beside it. */
const stored = async (app: KeptApp) => ({
  payments: await payments(app),
  others: await app.query(
    `SELECT kind, status, amount FROM entries
      WHERE loan_id = 'l1' AND kind NOT IN ('loan-principal', 'loan-payment')`,
  ),
  binned: await binned(app),
});
const UNDONE = { payments: NOTHING_PAID, others: [], binned: [] };

async function loanPage(app: KeptApp) {
  await app.go('/plan/loans/l1');
  await app.settle();
}

async function forgive(app: KeptApp) {
  await loanPage(app);
  await press(app, 'Forgive remaining');
  const dialog = within(await screen.findByRole('dialog', { name: 'Forgive remaining' }));
  await app.user.click(await dialog.findByRole('button', { name: 'Forgive remaining' }));
  await app.settle();
}

async function respread(app: KeptApp) {
  await loanPage(app);
  const [button] = screen.queryAllByRole('button', { name: 'Respread' });
  if (button !== undefined) await app.user.click(button);
  await app.settle();
}

/** The Loan's editor: `text` typed into `label`, then Save. */
async function editLoan(app: KeptApp, label: string, text: string) {
  await app.go('/plan/loans/l1/edit');
  await screen.findByDisplayValue('Car loan');
  await app.settle();
  const dialog = within(screen.getByRole('dialog', { name: 'Edit loan' }));
  const field = dialog.getByLabelText(label);
  await app.user.clear(field);
  await app.user.type(field, text);
  await app.user.click(dialog.getByRole('button', { name: /^Save$/ }));
  await app.settle();
}

const loan = (app: KeptApp) => app.query("SELECT name, principal FROM loans WHERE id = 'l1'");

describe.each([
  ['Record payment', recordPayment],
  ['Pay now', payNow],
] as const)('while the Undo of %s is kept', (_way, pay) => {
  it('Forgive is refused in words and forgives nothing', async () => {
    const { app } = await undoKept(pay, keep);
    await forgive(app);
    await app.mend();
    await app.settle();
    expect(app.unsaved()).toBe(0);
    expect(await stored(app)).toEqual(UNDONE);
    // 750.00 was left at the press; the Undo made it 1,000.00.
    expect(
      (await screen.findAllByText('Nothing was forgiven. What is left on this loan has changed.'))
        .length,
    ).toBeGreaterThan(0);
  });

  it('Respread is done on the plan that the Undo gives', async () => {
    const { app } = await undoKept(pay, keep);
    await respread(app);
    await app.mend();
    await app.settle();
    expect(app.unsaved()).toBe(0);
    // 1,000.00 is left, in four equal Installments on the same dates.
    expect(await stored(app)).toEqual({
      ...UNDONE,
      payments: [...NOTHING_PAID.slice(0, 3), waits('2027-03-05')],
    });
  });

  it('a new name of the Loan leaves the plan as the Undo gives it', async () => {
    const { app } = await undoKept(pay, keep);
    await editLoan(app, 'Loan name', 'Auto');
    await app.mend();
    await app.settle();
    expect(app.unsaved()).toBe(0);
    expect(await stored(app)).toEqual(UNDONE);
    expect(await loan(app)).toEqual([{ name: 'Auto', principal: 100000 }]);
  });

  it('a new amount of the Loan asks for no more than the new amount', async () => {
    const { app } = await undoKept(pay, keep);
    await editLoan(app, 'Loan amount', '1200');
    await app.mend();
    await app.settle();
    expect(app.unsaved()).toBe(0);
    expect(await stored(app)).toEqual({
      ...UNDONE,
      payments: [
        waits('2026-12-05', 30000),
        waits('2027-01-05', 30000),
        waits('2027-02-05', 30000),
        waits('2027-03-05', 30000),
      ],
    });
    expect(await loan(app)).toEqual([{ name: 'Car loan', principal: 120000 }]);
  });
});
