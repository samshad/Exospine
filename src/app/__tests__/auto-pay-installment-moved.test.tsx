/** A kept Auto-pay Installment payment pays only the day and amount the run read (#737). */
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { getLoan } from '@/db/repositories/loans-repository';
import { type LoanId, utcMillis } from '@/domain';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openKeptApp>>;

/** The person comes back on `day`, so Auto-pay runs again. */
async function runOn(app: App, day: string) {
  vi.setSystemTime(new Date(`${day}T15:00:00Z`));
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await app.settle();
}

/** The app with Auto-pay on, over the four Installments of 250.00 from 5 December. */
async function open(prepare: readonly string[] = []) {
  const app = await openKeptApp('/', [
    ...installmentLoanSeed(),
    ...prepare.map((sql) => ({ sql, params: [] })),
  ]);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.settle();
  await app.write('setting', setAutoPaySettingStatement('upcoming', true, utcMillis(2)));
  return app;
}

/** The same, with the payment of i2 refused and kept by the Save Tracker. */
async function openWithKeptPayment(prepare: readonly string[] = []) {
  const app = await open(prepare);
  app.refuseOnly('posted');
  await runOn(app, '2026-12-12');
  await vi.waitFor(() => {
    expect(app.unsaved()).toBe(1);
  });
  await app.settle();
  return app;
}

const change = (set: string) => ({
  sql: `UPDATE entries SET ${set}, updated_at = updated_at + 1 WHERE id = 'i2'`,
  params: [],
});
const movedTo = (day: string) => `due_on = '${day}', occurred_on = '${day}'`;

/** The Installments still waiting, each payment made, and what is left of the Loan. */
async function stored(app: App) {
  const waits = await app.query(
    `SELECT id, amount, due_on, occurred_on FROM entries
     WHERE loan_id = 'l1' AND status = 'scheduled' ORDER BY id`,
  );
  const paid = await app.query(
    `SELECT amount, occurred_on FROM entries
     WHERE loan_id = 'l1' AND kind = 'loan-payment' AND status = 'posted'`,
  );
  const loan = await getLoan({ query: app.query }, 'l1' as LoanId);
  return { waits, paid, left: loan?.remaining };
}

const waiting = (id: string, day: string, amount = 25000) => ({
  id,
  amount,
  due_on: day,
  occurred_on: day,
});
const LATER = [
  waiting('i3', '2027-01-05'),
  waiting('i4', '2027-02-05'),
  waiting('i5', '2027-03-05'),
];
const untouched = (day: string, amount = 25000) => ({
  waits: [waiting('i2', day, amount), ...LATER],
  paid: [],
  left: 100000,
});
const paidOn = (day: string, amount = 25000) => ({
  waits: LATER,
  paid: [{ amount, occurred_on: day }],
  left: 100000 - amount,
});

const saidNothing = () => {
  expect(screen.queryByText(/Paid \d+ scheduled/)).not.toBeInTheDocument();
  expect(screen.queryByText(/\bgone\b|recorded/)).not.toBeInTheDocument();
};

async function sendKept(app: App) {
  app.work();
  await app.retry();
  expect(app.unsaved()).toBe(0);
}

it.each([
  ['a later day', '2027-01-02', '2027-01-02'],
  ['an earlier day', '2026-12-01', '2026-12-13'],
  ['another day that has passed', '2026-12-08', '2026-12-13'],
])(
  'leaves an Installment moved to %s while its save waited; a later run pays it once',
  async (_, day, run) => {
    const app = await openWithKeptPayment();
    await app.meanwhile([change(movedTo(day))]);
    await sendKept(app);
    expect(await stored(app)).toEqual(untouched(day));
    saidNothing();

    // The same open app, on a later day: "original day" dates the payment on the new Due date.
    await runOn(app, run);
    expect(await stored(app)).toEqual(paidOn(day));
    await app.retry();
    expect(await stored(app)).toEqual(paidOn(day));
  },
);

it('leaves it when the amount and the day both changed, then pays both as they are', async () => {
  const app = await openWithKeptPayment();
  await app.meanwhile([change(`amount = 20000, ${movedTo('2026-12-08')}`)]);
  await sendKept(app);
  expect(await stored(app)).toEqual(untouched('2026-12-08', 20000));
  saidNothing();

  await runOn(app, '2026-12-13');
  // The 50.00 not paid stays owed, by the loan rule.
  expect((await stored(app)).paid).toEqual([{ amount: 20000, occurred_on: '2026-12-08' }]);
  expect((await stored(app)).left).toBe(80000);
});

it('pays an Installment nobody moved once, once storage is back', async () => {
  const app = await openWithKeptPayment();
  await sendKept(app);
  expect(await stored(app)).toEqual(paidOn('2026-12-05'));
});

it('pays an Installment with no stored Due date once, as before', async () => {
  const app = await openWithKeptPayment(["UPDATE entries SET due_on = NULL WHERE id = 'i2'"]);
  await sendKept(app);
  expect(await stored(app)).toEqual(paidOn('2026-12-05'));
});

it('pays the next overdue one on the day a later pass of the same run read, not the first', async () => {
  const app = await open();
  const move = change(movedTo('2027-01-09'));
  // i3 moves while i2 is written; the run then reads the Installments again.
  app.changeBefore({ ...move, sql: move.sql.replace("'i2'", "'i3' AND due_on = '2027-01-05'") });
  await runOn(app, '2027-01-20');
  const { waits, paid, left } = await stored(app);
  expect(waits).toEqual(LATER.slice(1));
  expect(paid.map((one) => one.occurred_on).sort()).toEqual(['2026-12-05', '2027-01-09']);
  expect(left).toBe(50000);
});

it('pays nothing and says nothing when the move lands between the read and the write', async () => {
  const app = await open();
  // Put before every write; only the first one finds the old day, so the second plan is not stale.
  const move = change(movedTo('2027-01-02'));
  app.changeBefore({ ...move, sql: `${move.sql} AND due_on = '2026-12-05'` });
  await runOn(app, '2026-12-12');
  expect(await stored(app)).toEqual(untouched('2027-01-02'));
  expect(app.unsaved()).toBe(0);
  saidNothing();
});
