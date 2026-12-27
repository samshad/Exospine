/** An Entry linked to a Loan and the kept Undo of a payment of that Loan, in both orders (#700). */
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { amountField, button, inEditor, press, queryEditor } from './helpers/kept-editor';
import {
  binned,
  type KeptApp,
  NOTHING_PAID,
  paid,
  payments,
  recordPayment,
  undoKept,
  waits,
} from './helpers/kept-loan-undo';
import { fillLinked } from './helpers/linked-held';
import { INSTALLMENTS, openLoanPage } from './helpers/loan-action-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

let opened: KeptApp | undefined;
// The first load of the lazy Loan code takes longer than `settle` waits.
beforeAll(async () => {
  await import('@/db/hooks/save-linked-entry');
});
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

it('a new linked Entry waits for the kept Undo, then pays the restored Installment once', async () => {
  const { app } = await undoKept(recordPayment, (one) => {
    opened = one;
  });
  await fillLinked(app);
  expect(button('Save')).toBeDisabled();
  expect(button('Save & add another')).toBeDisabled();
  expect(inEditor().getByText(KEPT_LINE)).toBeVisible();
  // The Enter key cannot go around the button.
  await app.user.type(amountField(), '{Enter}');
  await app.settle();
  expect(app.unsaved()).toBe(1);

  await app.mend();
  await app.settle();
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(amountField()).toHaveValue('250');
  expect(button('Save')).toBeEnabled();
  await press(app);

  expect(queryEditor()).toBeNull();
  // The December Installment of the restored plan, not January's.
  expect(await payments(app)).toEqual([paid, ...NOTHING_PAID.slice(1)]);
  expect(await binned(app)).toEqual([]);
});

it('Undo of a payment while a new linked Entry is kept: both are stored, each once', async () => {
  const app = await openLoanPage(INSTALLMENTS);
  opened = app;
  await recordPayment(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  // The toast stays while the pointer is on it, so the steps below cannot outrun its 5 seconds.
  fireEvent.mouseEnter(undo);

  await fillLinked(app);
  app.refuse();
  await press(app);
  await app.user.click(button('Cancel'));
  await app.settle();
  expect(app.unsaved()).toBe(1);

  await app.user.click(screen.getByRole('button', { name: 'Undo' }));
  await app.settle();
  expect(app.unsaved()).toBe(2);

  await app.mend();
  await app.settle();
  // January stays paid by the linked Entry, December waits again: 950.00 in all, as at the start.
  expect(await payments(app)).toEqual([
    paid,
    waits('2026-12-05'),
    waits('2027-02-05'),
    waits('2027-03-05', 20000),
  ]);
  expect(await binned(app)).toEqual([]);
  expect(app.unsaved()).toBe(0);
  expect(screen.queryByText(/^Couldn't/)).toBeNull();
});
