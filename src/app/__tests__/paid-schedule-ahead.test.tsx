/** #700: a paid Entry with a schedule, switched to a Transfer and dated ahead, waits with its Series and dates. */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, Entry, EntryId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, setDate, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const MONTHLY = { scheduleKind: 'subscription', repeatEvery: 1, repeatUnit: 'monthly' } as const;

/** The paid Entry `p1`, saved as a Transfer to Savings dated 2027-01-31. */
async function switchAhead(over: Partial<Entry>) {
  const paid = testEntry({
    id: 'p1' as EntryId,
    title: 'Rent',
    status: 'posted',
    occurredOn: day('2026-12-05'),
    ...over,
  });
  const app = openSchedule('/entries/p1', [
    accountStatement(testAccount({ id: 'acct-sav' as AccountId, name: 'Savings' })),
    ...entrySeed([paid]),
  ]);
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  await app.user.click(await screen.findByRole('combobox', { name: 'To' }));
  await app.user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
  setDate(screen.getByRole('dialog'), '2027-01-31');
  await app.user.click(screen.getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
  return app;
}

type App = Awaited<ReturnType<typeof switchAhead>>;

/** The waiting rows: both halves of the one Transfer that waits. */
const waiting = (app: App) =>
  app.query(
    `SELECT id, due_on, series_id, series_on, series_day FROM entries
      WHERE status = 'scheduled' ORDER BY direction DESC`,
  );

/** Pays or skips the Transfer that waits, in its editor. */
async function resolve(app: App, action: 'Mark paid' | 'Skip') {
  const [out] = await waiting(app);
  await act(() => app.router.navigate(`/entries/${String(out?.id)}`));
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('button', { name: action }));
  await closed('Edit entry');
}

const both = (fields: object): unknown[] => [
  expect.objectContaining(fields),
  expect.objectContaining(fields),
];

it.each([
  { name: 'no Due date and no Series id', over: {}, series: 'p1', action: 'Mark paid' },
  { name: 'no Due date and no Series id', over: {}, series: 'p1', action: 'Skip' },
  {
    name: 'a Series id and no Due date',
    over: { seriesId: 's' },
    series: 's',
    action: 'Mark paid',
  },
  { name: 'a Series id and no Due date', over: { seriesId: 's' }, series: 's', action: 'Skip' },
] as const)('$name: $action keeps the Series and its 31st', async ({ over, series, action }) => {
  const app = await switchAhead({ ...MONTHLY, ...over });
  const dates = { due_on: '2027-01-31', series_on: '2027-01-31', series_day: 31 };
  expect(await waiting(app)).toEqual(both({ ...dates, series_id: series }));
  await resolve(app, action);
  expect(await waiting(app)).toEqual(both({ due_on: '2027-02-28', series_id: series }));
  await resolve(app, action);
  expect(await waiting(app)).toEqual(both({ due_on: '2027-03-31', series_id: series }));
});

it('gives a Subscription with a Due date its Series id and the picked date as its Due date', async () => {
  const app = await switchAhead({ ...MONTHLY, dueOn: day('2026-12-05') });
  expect(await waiting(app)).toEqual(both({ due_on: '2027-01-31', series_id: 'p1' }));
});

it.each([
  {
    name: 'next bill made',
    made: true,
    dates: { series_on: '2026-12-05', series_day: null },
  },
  {
    name: 'next bill not made',
    made: false,
    dates: { series_on: '2027-01-31', series_day: 31 },
  },
])('$name: both halves get the same dates over an old Due date', async ({ made, dates }) => {
  const app = await switchAhead({
    ...MONTHLY,
    seriesId: 's',
    dueOn: day('2026-12-05'),
    nextOccurrenceCreated: made,
  });
  expect(await waiting(app)).toEqual(both({ due_on: '2027-01-31', series_id: 's', ...dates }));
});

it('gives a paid Upcoming without a Due date the new date, and no Series', async () => {
  const app = await switchAhead({ scheduleKind: 'upcoming' });
  expect(await waiting(app)).toEqual(
    both({ due_on: '2027-01-31', series_id: null, series_on: null }),
  );
});
