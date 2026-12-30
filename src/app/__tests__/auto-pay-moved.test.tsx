/** A kept Auto-pay run pays only a row that is still due on the day it was read (#737). */
import { createAccountStatements } from '@/db/repositories/accounts-repository';
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { testTransfer } from '@/db/testing';
import { binAccount } from '@/db/testing/bin-fixture';
import { type AccountId, DEFAULT_ACCOUNT_ID, utcMillis } from '@/domain';
import { act, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { bill, openWithKeptRun, row, stored, sub, waiting } from './helpers/auto-pay-kept';
import { closed, editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type App = Awaited<ReturnType<typeof openWithKeptRun>>;

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** A change stored elsewhere while the Auto-pay save waits: the row moves to `to`. */
const move = (app: App, id: string, to: string) =>
  app.meanwhile([
    {
      sql: 'UPDATE entries SET due_on = ?, occurred_on = ?, updated_at = updated_at + 1 WHERE id = ?',
      params: [to, to, id],
    },
  ]);

/** Storage is back and the kept run is sent. */
const sendKept = async (app: App) => {
  app.work();
  await app.retry();
  expect(app.unsaved()).toBe(0);
};

/** The person comes back on `day`, so Auto-pay runs again. */
async function runOn(app: App, day: string) {
  vi.setSystemTime(new Date(`${day}T15:00:00Z`));
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await app.settle();
}

/** Paid on its Due date ("Mark as paid on original day" is on), with the next one waiting. */
const paidOnce = (due: string, next: string) => [row('posted', due, due, 1), waiting(next)];

it('leaves a bill alone that the person moved to a later day in the editor', async () => {
  const app = await openWithKeptRun([bill()]);
  const dialog = await editor('Edit entry');
  const inputs = within(dialog).getAllByLabelText('Pick a date');
  for (const input of inputs) fireEvent.change(input, { target: { value: '2027-01-05' } });
  await app.user.click(within(dialog).getByRole('button', { name: /^Save/ }));
  await closed('Edit entry');
  const moved = await stored(app);
  expect(moved).toEqual([{ ...waiting('2027-01-05', 'Rent'), next_occurrence_created: 0 }]);

  await sendKept(app);
  expect(await stored(app)).toEqual(moved);

  await runOn(app, '2027-01-05');
  expect(await stored(app)).toEqual([row('posted', '2027-01-05', '2027-01-05', 0, 'Rent')]);
});

it('still pays a bill that nobody moved, once storage is back', async () => {
  const app = await openWithKeptRun([bill()]);
  await sendKept(app);
  expect(await stored(app)).toEqual([row('posted', '2026-12-10', '2026-12-10', 0)]);
});

it('pays a moved Subscription once on the new day, with one next occurrence', async () => {
  const app = await openWithKeptRun([sub()]);
  await move(app, 'u1', '2027-01-05');
  await sendKept(app);
  expect(await stored(app)).toEqual([waiting('2027-01-05')]);

  await runOn(app, '2027-01-05');
  // The next one keeps the Series day, the 10th: only the one occurrence was moved.
  expect(await stored(app)).toEqual(paidOnce('2027-01-05', '2027-01-10'));
  await app.retry();
  expect(await stored(app)).toEqual(paidOnce('2027-01-05', '2027-01-10'));
});

it('pays once when the answer is lost and the write is sent again', async () => {
  const app = await openWithKeptRun([sub()]);
  app.work();
  app.loseAnswer();
  await app.retry();
  await app.retry();
  expect(app.unsaved()).toBe(0);
  expect(await stored(app)).toEqual(paidOnce('2026-12-10', '2027-01-10'));
});

it('leaves a moved bill alone at the last try of a tab that hands over ("Use here")', async () => {
  const app = await openWithKeptRun([sub()]);
  await move(app, 'u1', '2027-01-05');
  app.work();
  await app.finish();
  expect(app.unsaved()).toBe(0);
  expect(await stored(app)).toEqual([waiting('2027-01-05')]);
});

it('pays a row with no stored Due date once', async () => {
  const app = await openWithKeptRun([sub({ dueOn: null })]);
  await sendKept(app);
  expect(await stored(app)).toEqual(paidOnce('2026-12-10', '2027-01-10'));
});

it('leaves a bill moved to an earlier day, and the next run pays it once', async () => {
  const app = await openWithKeptRun([sub()]);
  await move(app, 'u1', '2026-12-08');
  await sendKept(app);
  expect(await stored(app)).toEqual([waiting('2026-12-08')]);

  await runOn(app, '2026-12-13');
  expect(await stored(app)).toEqual(paidOnce('2026-12-08', '2027-01-10'));
});

it('leaves a bill that was moved away and back waiting; the next run pays it once', async () => {
  const app = await openWithKeptRun([sub()]);
  await move(app, 'u1', '2027-01-05');
  await move(app, 'u1', '2026-12-10');
  await sendKept(app);
  expect(await stored(app)).toEqual([waiting('2026-12-10')]);

  await runOn(app, '2026-12-13');
  expect(await stored(app)).toEqual(paidOnce('2026-12-10', '2027-01-10'));
});

it('leaves a changed amount waiting; the next run pays it and carries it on', async () => {
  const app = await openWithKeptRun([sub()]);
  await app.meanwhile([
    {
      sql: "UPDATE entries SET amount = 7777, updated_at = updated_at + 1 WHERE id = 'u1'",
      params: [],
    },
  ]);
  await sendKept(app);
  expect(await stored(app)).toEqual([{ ...waiting('2026-12-10'), amount: 7777 }]);

  await runOn(app, '2026-12-13');
  const after = [
    { ...row('posted', '2026-12-10', '2026-12-10', 1), amount: 7777 },
    { ...waiting('2027-01-10'), amount: 7777 },
  ];
  expect(await stored(app)).toEqual(after);
  await app.retry();
  expect(await stored(app)).toEqual(after);
});

const transfer = () => {
  const { id: _id, ...fields } = sub();
  const shared = { ...fields, kind: 'transfer' as const, categoryId: null };
  return testTransfer('t', DEFAULT_ACCOUNT_ID, 'sav' as AccountId, shared);
};

/** Both halves of one row state, outflow first. */
const halves = (one: object) => ['inflow', 'outflow'].map((direction) => ({ ...one, direction }));

it.each(['t-out', 't-in'])('writes nothing for a Transfer when only %s has moved', async (half) => {
  const app = await openWithKeptRun(transfer(), [
    ...createAccountStatements(binAccount('sav'), null, utcMillis(1)),
  ]);
  await move(app, half, '2027-01-05');
  const moved = await stored(app);
  expect(moved).toHaveLength(2);
  expect(moved.map(({ status }) => status)).toEqual(['scheduled', 'scheduled']);

  await sendKept(app);
  expect(await stored(app)).toEqual(moved);
});

it.each([[['t-out']], [['t-in']], [['t-out', 't-in']]])(
  'pays both halves today with "original day" off and no Due date stored on %j',
  async (bare) => {
    const rows = transfer().map((one) => (bare.includes(one.id) ? { ...one, dueOn: null } : one));
    const app = await openWithKeptRun(rows, [
      ...createAccountStatements(binAccount('sav'), null, utcMillis(1)),
      setAutoPaySettingStatement('originalDay', false, utcMillis(1)),
    ]);
    await sendKept(app);
    expect(await stored(app)).toEqual([
      ...halves(row('posted', '2026-12-10', '2026-12-12', 1)),
      ...halves(waiting('2027-01-10')),
    ]);
  },
);

it('pays both halves of a Transfer that nobody moved, with one next occurrence each', async () => {
  const app = await openWithKeptRun(transfer(), [
    ...createAccountStatements(binAccount('sav'), null, utcMillis(1)),
  ]);
  await sendKept(app);
  expect(await stored(app)).toEqual([
    ...halves(row('posted', '2026-12-10', '2026-12-10', 1)),
    ...halves(waiting('2027-01-10')),
  ]);
});
