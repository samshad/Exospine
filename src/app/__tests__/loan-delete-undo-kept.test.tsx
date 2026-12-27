/** Delete of the Loan while the Undo of its only payment is kept (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  binned,
  type KeptApp,
  NOTHING_PAID,
  payments,
  payNow,
  press,
  undoKept,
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

it('is refused with "Can\'t delete", and the Loan stays with every row', async () => {
  const { app } = await undoKept(payNow, (kept) => {
    opened = kept;
  });
  await app.go('/plan/loans/l1');
  await app.settle();
  await press(app, 'Delete');
  const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "Car loan"' });
  expect(within(refused).getByText('1 entry uses it.')).toBeVisible();
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await app.query("SELECT name FROM loans WHERE id = 'l1'")).toEqual([{ name: 'Car loan' }]);
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await binned(app)).toEqual([]);
});
