/** Auto-pay leaves a Loan out while the Undo of one of its payments is kept (#700). */
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { utcMillis } from '@/domain';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  binned,
  type KeptApp,
  NOTHING_PAID,
  paid,
  payments,
  payNow,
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

/** The person comes back to the tab: what runs Auto-pay again on the same day. */
async function comeBack(app: KeptApp) {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  await app.settle();
}

it('leaves the Loan out while the Undo is kept, and pays it at the next return to the tab', async () => {
  // Pay now takes the Installment of 5 Dec; the one of 5 Jan is made due today (12 Dec).
  const { app } = await undoKept(payNow, (kept) => {
    opened = kept;
  });
  await app.meanwhile([
    {
      sql: `UPDATE entries SET occurred_on = '2026-12-12', due_on = '2026-12-12' WHERE id = 'i3'`,
      params: [],
    },
    setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
  ]);
  const dueToday = { status: 'scheduled', amount: 25000, due_on: '2026-12-12' };
  const waiting = [dueToday, ...NOTHING_PAID.slice(2)];
  await comeBack(app);
  expect(await payments(app)).toEqual([paid, ...waiting]);
  expect(screen.queryByText(/automatically/)).toBeNull();

  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual([NOTHING_PAID[0], ...waiting]);
  await comeBack(app);
  expect(await screen.findByText('Paid 2 scheduled entries automatically.')).toBeVisible();
  expect(await payments(app)).toEqual([paid, paid, ...NOTHING_PAID.slice(2)]);
  expect(await binned(app)).toEqual([]);
});
