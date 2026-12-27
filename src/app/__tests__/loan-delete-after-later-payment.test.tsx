/** Delete of a Loan payment's Entry after a later action on the same Loan (#700). */
import { screen, within } from '@testing-library/react';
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

/** Record Payment 100.00, then `later`, then open the 100.00 Entry and press Delete. */
async function deleteAfter(later: (app: App) => Promise<void>) {
  const app = await paidHundred();
  const [first] = await app.query<{ id: string }>(
    "SELECT id FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment' AND amount = 10000",
  );
  const id = first?.id ?? '';
  await later(app);
  await app.go(`/entries/${id}`);
  const editor = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
  await editor.findByLabelText('Amount');
  await app.user.click(editor.getByRole('button', { name: 'Delete' }));
  await app.settle();
  expect(await app.query(`SELECT id FROM entries WHERE id = '${id}'`)).toEqual([]);
  expect(await app.query('SELECT item_type, item_id, amount_minor FROM recently_deleted')).toEqual([
    { item_type: 'entry', item_id: id, amount_minor: 10000 },
  ]);
  return app;
}

// The 100.00 took the only waiting Installment, and Delete changes no plan row. So in each case less
// can wait than is left, which is allowed: the rest is owed with no due date.
it('a later payment: nothing waits of 130.00 left', async () => {
  const app = await deleteAfter((open) => record(open, '120'));
  expect(await waitingRows(app)).toEqual([]);
  expect(await sums(app)).toEqual({ waiting: 0, left: 13000 });
});

it('a later forgiveness: nothing waits of 100.00 left', async () => {
  const app = await deleteAfter(forgive);
  expect(await waitingRows(app)).toEqual([]);
  expect(await sums(app)).toEqual({ waiting: 0, left: 10000 });
});

it('a later Respread: 150.00 waits of 250.00 left', async () => {
  const app = await deleteAfter(respread);
  // Respread set the 150.00 then left on a new Installment.
  expect(await waitingRows(app)).toEqual([{ amount: 15000, due_on: '2027-04-05' }]);
  expect(await sums(app)).toEqual({ waiting: 15000, left: 25000 });
});
