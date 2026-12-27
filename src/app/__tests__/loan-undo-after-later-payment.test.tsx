/** Undo of a Loan payment pressed after a later action on the same Loan (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  type App,
  forgive,
  paidHundred,
  record,
  respread,
  sums,
  waitingRows,
} from './helpers/loan-later-action';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** Record Payment 100.00, then `later`, then the Undo of the 100.00 (its toast is still there). */
async function undoAfter(later: (app: App) => Promise<void>) {
  const app = await paidHundred();
  const first = await screen.findByRole('button', { name: 'Undo' });
  await later(app);
  expect(first.isConnected).toBe(true);
  await app.user.click(first);
  await app.settle();
  return app;
}

it('a later payment: what waits is never more than what is left', async () => {
  const app = await undoAfter((open) => record(open, '120'));
  const { waiting, left } = await sums(app);
  expect(screen.getByRole('main')).toHaveTextContent(/Balance Left\$130\.00/);
  expect(await waitingRows(app)).toEqual([{ amount: 13000, due_on: '2027-03-05' }]);
  expect({ waiting, left }).toEqual({ waiting: 13000, left: 13000 });
});

// Borrow more is offered on a Flexible Loan only (`loan-amounts.ts`), which has no Installments.
it('a later forgiveness: what waits is never more than what is left', async () => {
  const app = await undoAfter(forgive);
  expect(await waitingRows(app)).toEqual([{ amount: 10000, due_on: '2027-03-05' }]);
  expect(await sums(app)).toEqual({ waiting: 10000, left: 10000 });
});

it('a later Respread: what waits is never more than what is left', async () => {
  const app = await undoAfter(respread);
  expect(await waitingRows(app)).toEqual([{ amount: 25000, due_on: '2027-03-05' }]);
  expect(await sums(app)).toEqual({ waiting: 25000, left: 25000 });
});
