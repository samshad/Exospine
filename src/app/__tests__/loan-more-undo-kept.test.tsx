/** The row of Lend or Borrow more, or the dialog again, while the Undo of it is kept (#700). */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept } from './helpers/kept-app';
import { FLEXIBLE, LENT, openLoanPage } from './helpers/loan-action-app';
import { editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
type App = Awaited<ReturnType<typeof openLoanPage>>;

let opened: App | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** Every row of the Loan, and what lies in Recently Deleted. */
const stored = async (app: App) => ({
  rows: await app.query(
    `SELECT kind, status, amount, due_on FROM entries WHERE loan_id = 'l1' ORDER BY amount`,
  ),
  binned: await app.query('SELECT item_id FROM recently_deleted'),
});
const principal = (amount: number) => ({
  kind: 'loan-principal',
  status: 'posted',
  amount,
  due_on: null,
});
const RIGHT = { rows: [principal(100000)], binned: [] };

describe.each([
  ['Borrow more', 'more', FLEXIBLE],
  ['Lend more', 'lend', LENT],
] as const)('%s whose Undo is kept', (title, which, seed) => {
  /** 100.00 more, then its Undo while storage refuses. */
  async function undoKept() {
    const app = await openLoanPage(seed);
    opened = app;
    await app.fill(which, '100');
    await app.press(which);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await app.settle();
    const [made] = await app.query<{ id: string }>(
      `SELECT id FROM entries WHERE loan_id = 'l1' AND amount = 10000`,
    );
    app.refuse();
    await app.user.click(undo);
    await app.settle();
    expect(app.unsaved()).toBe(1);
    return { app, madeId: made?.id ?? '' };
  }

  async function deleteWhileKept() {
    const { app, madeId } = await undoKept();
    await app.go(`/entries/${madeId}`);
    const dialog = await editor('Edit entry');
    await app.user.click(await within(dialog).findByRole('button', { name: 'Delete' }));
    await app.settle();
    await app.mend();
    return app;
  }

  it('control: the kept Undo alone takes the amount back', async () => {
    const { app } = await undoKept();
    await app.mend();
    expect(await stored(app)).toEqual(RIGHT);
  });

  it('a Delete of its row waits for the Undo', async () => {
    const app = await deleteWhileKept();
    expect(await stored(app)).toEqual(RIGHT);
  });

  it('a Delete and then a Restore do not bring the amount back', async () => {
    const app = await deleteWhileKept();
    await app.go('/settings/recently-deleted');
    await act(() => new Promise<void>((done) => setTimeout(done, 300)));
    const [restore] = screen.queryAllByRole('button', { name: /^Restore/ });
    if (restore !== undefined) await app.user.click(restore);
    await app.settle();
    expect(await stored(app)).toEqual(RIGHT);
  });

  it('the same dialog waits, and then writes beside what the Undo left', async () => {
    const { app } = await undoKept();
    await app.fill(which, '50');
    await app.press(which);
    await expectKept(title, title);
    await app.mend();
    expect(await stored(app)).toEqual(RIGHT);
    await app.press(which);
    expect(await stored(app)).toEqual({
      rows: [principal(5000), principal(100000)],
      binned: [],
    });
  });
});
