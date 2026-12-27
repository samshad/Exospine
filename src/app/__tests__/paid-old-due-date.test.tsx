/** #700: a paid Entry switched to a Transfer dated ahead is due on the date the person picked. */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CivilDate, Entry, EntryId, GoalId, MinorUnits } from '@/domain';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, setDate, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const savings = accountStatement(testAccount({ id: 'acct-sav' as AccountId, name: 'Savings' }));
const MONTHLY = { scheduleKind: 'subscription', repeatEvery: 1, repeatUnit: 'monthly' } as const;
const paidOn = (on: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: 'p1' as EntryId,
    title: 'Rent',
    status: 'posted',
    occurredOn: day('2026-12-05'),
    dueOn: day(on),
    ...over,
  });
const SERIES = { ...MONTHLY, seriesId: 's' };
const MADE = { ...SERIES, nextOccurrenceCreated: true };
/** The next bill that waits already. */
const next = (on: string, over: Partial<Entry> = {}) =>
  paidOn(on, { ...SERIES, id: 'n1' as EntryId, status: 'scheduled', occurredOn: day(on), ...over });

type App = ReturnType<typeof openSchedule>;

/** Opens `p1`, saves it as a Transfer to Savings dated `on`. */
async function switchTo(
  on: string,
  entries: readonly Entry[],
  more = [savings],
  goalWay?: 'Add to goal',
) {
  const app = openSchedule('/entries/p1', [...more, ...entrySeed([...entries])]);
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  await app.user.click(await screen.findByRole('combobox', { name: 'To' }));
  await app.user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
  if (goalWay) await app.user.click(await screen.findByRole('radio', { name: goalWay }));
  setDate(screen.getByRole('dialog'), on);
  await app.user.click(screen.getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
  return app;
}

/** Each waiting Entry once (a Transfer by its From half): its Due date, Series date and Series day. */
const waiting = async (app: App) =>
  (
    await app.query(
      `SELECT due_on, series_on, series_day FROM entries
        WHERE status = 'scheduled' AND direction = 'outflow' ORDER BY due_on, transfer_group`,
    )
  ).map((row) => [row.due_on, row.series_on, row.series_day]);

async function resolve(app: App, id: string, action: 'Mark paid' | 'Skip') {
  await act(() => app.router.navigate(`/entries/${id}`));
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('button', { name: action }));
  await closed('Edit entry');
}

const N1 = ['2027-01-05', null, null];

it.each(['Mark paid', 'Skip'] as const)(
  'next bill made: it stays on 5 January, and %s makes no second one',
  async (action) => {
    const app = await switchTo('2027-01-31', [paidOn('2026-12-05', MADE), next('2027-01-05')]);
    expect(await waiting(app)).toEqual([N1, ['2027-01-31', '2026-12-05', null]]);
    await resolve(app, 'p1', action);
    expect(await waiting(app)).toEqual([N1]);
    await resolve(app, 'n1', action);
    expect(await waiting(app)).toEqual([['2027-02-05', null, null]]);
  },
);

it('next bill made, and the picked date is its date: paying makes no other', async () => {
  const app = await switchTo('2027-01-05', [paidOn('2026-12-05', MADE), next('2027-01-05')]);
  expect(await waiting(app)).toEqual(
    expect.arrayContaining([N1, ['2027-01-05', '2026-12-05', null]]),
  );
  await resolve(app, 'p1', 'Mark paid');
  expect(await waiting(app)).toEqual([N1]);
});

it('next bill made: a Series on the 31st keeps its date and day', async () => {
  const old = { ...MADE, seriesOn: day('2026-10-31'), seriesDay: 31 };
  const app = await switchTo('2027-01-15', [
    paidOn('2026-11-30', old),
    next('2026-12-31', { seriesDay: 31 }),
  ]);
  expect(await waiting(app)).toEqual([
    ['2026-12-31', null, 31],
    ['2027-01-15', '2026-10-31', 31],
  ]);
});

it.each(['Mark paid', 'Skip'] as const)(
  'no next bill made and no Series id: the Series starts at the picked date, %s',
  async (action) => {
    const app = await switchTo('2027-01-31', [paidOn('2026-12-05', MONTHLY)]);
    expect(await waiting(app)).toEqual([['2027-01-31', '2027-01-31', 31]]);
    await resolve(app, 'p1', action);
    expect(await waiting(app)).toEqual([['2027-02-28', null, 31]]);
  },
);

it.each(['Mark paid', 'Skip'] as const)(
  'a Series that ended on its end date stays ended after %s',
  async (action) => {
    const ended = { ...SERIES, repeatEndOn: day('2026-12-31') };
    const app = await switchTo('2027-01-31', [paidOn('2026-12-05', ended)]);
    expect((await waiting(app)).map(([due]) => due)).toEqual(['2027-01-31']);
    await resolve(app, 'p1', action);
    expect(await waiting(app)).toEqual([]);
  },
);

it.each(['Mark paid', 'Skip'] as const)(
  'a last bill paid early and moved before its Due date starts no new bill, %s',
  async (action) => {
    const ended = { ...SERIES, repeatEndOn: day('2027-01-31') };
    const app = await switchTo('2026-12-20', [paidOn('2027-01-05', ended)]);
    expect((await waiting(app)).map(([due]) => due)).toEqual(['2026-12-20']);
    await resolve(app, 'p1', action);
    expect(await waiting(app)).toEqual([]);
  },
);

it('a Series that ended at its Goal stays ended while the Goal is reached', async () => {
  const goal = goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' }));
  const goalId = 'g1' as GoalId;
  const before = testEntry({
    id: 'before' as EntryId,
    accountId: 'acct-sav' as AccountId,
    direction: 'inflow',
    occurredOn: day('2026-12-01'),
    amount: 9_000_000 as MinorUnits,
    goalId,
  });
  const app = await switchTo(
    '2027-01-31',
    [before, paidOn('2026-12-05', { ...SERIES, goalId })],
    [savings, goal],
    'Add to goal',
  );
  expect((await waiting(app)).map(([due]) => due)).toEqual(['2027-01-31']);
  await resolve(app, 'p1', 'Mark paid');
  expect(await waiting(app)).toEqual([]);
});

it.each(['Mark paid', 'Skip'] as const)(
  'an Upcoming waits for the picked date, and %s makes nothing',
  async (action) => {
    const app = await switchTo('2027-01-31', [paidOn('2026-12-05', { scheduleKind: 'upcoming' })]);
    expect(await waiting(app)).toEqual([['2027-01-31', null, null]]);
    await resolve(app, 'p1', action);
    expect(await waiting(app)).toEqual([]);
  },
);

it('a bill paid early and dated back on its Due date keeps its Series', async () => {
  const early = { ...SERIES, seriesOn: day('2027-01-05') };
  const app = await switchTo('2027-01-31', [paidOn('2027-01-31', early)]);
  expect(await waiting(app)).toEqual([['2027-01-31', '2027-01-05', null]]);
});

it('a skipped Entry offers no Transfer', async () => {
  openSchedule('/entries/p1', [
    savings,
    ...entrySeed([paidOn('2026-12-05', { ...MADE, status: 'skipped' })]),
  ]);
  const dialog = await editor('Edit entry');
  expect(within(dialog).queryByRole('tab', { name: 'Transfer' })).toBeNull();
});

/** Starts the app again on `at`, on the rows that `app` stored, and lets Auto-pay run. */
async function restart(app: App, at: string) {
  const rows = await app.query('SELECT * FROM entries');
  cleanup();
  vi.setSystemTime(new Date(`${at}T15:00:00Z`));
  const again = openSchedule('/entries', [
    savings,
    ...rows.map((row) => ({
      sql: `INSERT INTO entries (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row)
        .map(() => '?')
        .join(', ')})`,
      params: Object.values(row),
    })),
  ]);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await new Promise((done) => setTimeout(done, 1500));
  return again;
}

const dues = async (app: App) =>
  (
    await app.query(
      "SELECT status, due_on FROM entries WHERE direction = 'outflow' ORDER BY due_on, status",
    )
  ).map((row) => `${String(row.status)} ${String(row.due_on)}`);

it('Auto-pay leaves it at the next start, and pays each bill once when they are due', async () => {
  const app = await switchTo('2027-01-31', [paidOn('2026-12-05', MADE), next('2027-01-05')]);
  const sameDay = await restart(app, '2026-12-12');
  expect(await dues(sameDay)).toEqual(['scheduled 2027-01-05', 'scheduled 2027-01-31']);
  const later = await restart(sameDay, '2027-01-31');
  expect(await dues(later)).toEqual([
    'posted 2027-01-05',
    'posted 2027-01-31',
    'scheduled 2027-02-05',
  ]);
});
