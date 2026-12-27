/**
 * "Pay now" in Scheduled while an Undo of the same Loan is kept (#700): never paid twice, never
 * more waiting than is left, and the Undo whole. A press on a row that the Undo itself changes
 * writes nothing until the Undo is saved, and says that a change is not saved.
 *
 * The numbers are the cases of the brief. A Forgive of a part cannot be done: `planForgive`
 * (`domain/loans/loan-actions.ts`) forgives all that is left, so case 6 uses a Respread.
 */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import * as h from './helpers/kept-undo-pay-now';
import { binned, paid, waits } from './helpers/kept-loan-undo';
import { type App, paidHundred, record, respread } from './helpers/loan-later-action';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

let opened: App | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});
const track = (app: App) => {
  opened = app;
};

const NOT_RECORDED =
  'This payment was not recorded. Look at your payments before you record it again.';
const recorded = () => h.toasts().filter((text) => text === 'Payment recordedUndo').length;
const posted = (amount: number) => ({ status: 'posted', amount, due_on: null });
/** Every payment row, Balance Left and what waits in all; nothing is left unsaved. */
const rows = (payments: object[], left: number, waiting: number, bin: object[] = []) => ({
  payments,
  left,
  waiting,
  binned: bin,
  unsaved: 0,
});
/** What Recently Deleted holds after the three Installments were deleted. */
const THREE = [
  { item_id: 'i2', amount_minor: 25000, entry_date: '2026-12-05' },
  { item_id: 'i3', amount_minor: 25000, entry_date: '2027-01-05' },
  { item_id: 'i4', amount_minor: 25000, entry_date: '2027-02-05' },
];

/** 1: Record Payment 100.00 of the only waiting row, Respread, keep the Undo. */
it('1 (ii): the row the Undo takes away is not paid, and the words say so', async () => {
  const app = await paidHundred();
  track(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await respread(app);
  await h.keep(app, undo);
  await h.payNowAt(app, 'ii', 0, 1);
  await h.mend(app);
  expect(await h.stored(app)).toEqual(rows([paid, paid, paid, waits('2027-03-05')], 25000, 25000));
  expect(h.toasts()).toContain(NOT_RECORDED);
  expect(recorded()).toBe(0);
});

/** 2: one row left, pay 100.00, Respread (3 × 300.00), pay 500.00, keep the first Undo. */
it.each(['i', 'ii'] as const)(
  '2 (%s): the row before the one the Undo takes away is paid once',
  async (moment) => {
    const { app, undo } = await h.respreadThree(track);
    await record(app, '500');
    await h.keep(app, undo);
    await h.payNowAt(app, moment, 0, 2);
    await h.mend(app);
    expect(await h.stored(app)).toEqual(
      rows([posted(30000), posted(50000), waits('2027-03-05', 20000)], 20000, 20000, THREE),
    );
    expect(h.toasts()).not.toContain(NOT_RECORDED);
    // The 500.00's own toast, and at (ii) the new one.
    expect(recorded()).toBe(moment === 'ii' ? 2 : 1);
  },
);

/** 3 and 4: pay 100.00 of the first row (the last one takes 100.00 more), keep its Undo. */
async function plainKept() {
  const app = await h.openLoan(track);
  await h.keep(app, await h.payThenUndoButton(app, '100'));
  return app;
}
const NONE_PAID = rows(
  [waits('2026-12-05'), waits('2027-01-05'), waits('2027-02-05'), waits('2027-03-05', 20000)],
  100000,
  95000,
);

it.each(['i', 'ii'] as const)(
  '3 (%s): the row the Undo makes smaller is not paid, and the Undo is stored',
  async (moment) => {
    const app = await plainKept();
    await h.payNowAt(app, moment, 2, 3);
    expect(h.toasts().filter((text) => text === KEPT_LINE)).toHaveLength(1);
    await h.mend(app);
    expect(await h.stored(app)).toEqual(NONE_PAID);
    expect(await binned(app)).toEqual([]);
    expect(recorded()).toBe(0);
  },
);

it.each(['i', 'ii'] as const)(
  '4 (%s): the row before it is paid once, and the Undo is stored',
  async (moment) => {
    const app = await plainKept();
    await h.payNowAt(app, moment, 1, 3);
    await h.mend(app);
    expect(await h.stored(app)).toEqual(
      rows(
        [posted(25000), waits('2026-12-05'), waits('2027-01-05'), waits('2027-03-05', 20000)],
        75000,
        70000,
      ),
    );
    expect(h.toasts()).not.toContain(NOT_RECORDED);
    expect(recorded()).toBe(moment === 'ii' ? 1 : 0);
  },
);

/** 5: 250.00 left, pay 100.00, pay 120.00, keep the Undo of the 100.00. */
it('5: no row shows Pay now while the Undo is kept', async () => {
  const app = await paidHundred();
  track(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await record(app, '120');
  await h.keep(app, undo);
  await app.go('/entries/scheduled');
  await app.settle();
  expect(screen.queryAllByRole('button', { name: 'Pay now' })).toEqual([]);
  await h.mend(app);
  expect(await h.stored(app)).toEqual(
    rows([posted(12000), paid, paid, paid, waits('2027-03-05', 13000)], 13000, 13000),
  );
});

/** 6: one row left, pay 100.00, Respread (3 × 300.00), keep the Undo: the third loses 100.00. */
it.each(['i', 'ii'] as const)(
  '6 (%s): the row a Respread made and the Undo shrinks is paid once, as shown',
  async (moment) => {
    const { app, undo } = await h.respreadThree(track);
    await h.keep(app, undo);
    await h.payNowAt(app, moment, 2, 3);
    await h.mend(app);
    expect(await h.stored(app)).toEqual(
      rows(
        [
          posted(30000),
          waits('2027-01-05', 30000),
          waits('2027-02-05', 30000),
          waits('2027-03-05', 10000),
        ],
        70000,
        70000,
        THREE,
      ),
    );
    expect(h.toasts()).not.toContain(NOT_RECORDED);
    expect(recorded()).toBe(moment === 'ii' ? 1 : 0);
  },
);
