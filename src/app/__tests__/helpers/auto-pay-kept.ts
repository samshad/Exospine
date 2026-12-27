/** A bill or Subscription whose Auto-pay save is kept by the Save Tracker (#737). */
import type { Statement } from '@/db';
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { entrySeed, testEntry } from '@/db/testing';
import { type CivilDate, type Entry, type EntryId, utcMillis } from '@/domain';
import { expect, vi } from 'vitest';

import { openKeptApp } from './kept-app';
import { editor } from './schedule-app';

const day = (value: string) => value as CivilDate;

/** A waiting Upcoming bill due 10 December (today is the 12th). */
export const bill = (over: Partial<Entry> = {}) =>
  testEntry({
    id: 'u1' as EntryId,
    title: 'Rent',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    ...over,
  });

/** The same as a monthly Subscription, so paying it makes a next occurrence. */
export const sub = (over: Partial<Entry> = {}) =>
  bill({
    scheduleKind: 'subscription',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 'u1',
    seriesOn: day('2026-12-10'),
    ...over,
  });

/** One stored row, as `stored` reads it. */
export const row = (
  status: string,
  due: string,
  occurred: string,
  made: number,
  title = 'Rent',
) => ({
  title,
  direction: 'outflow',
  status,
  amount: bill().amount,
  due_on: due,
  occurred_on: occurred,
  next_occurrence_created: made,
});

export const waiting = (due: string, title = 'Rent') => row('scheduled', due, due, 0, title);

export const stored = (app: Awaited<ReturnType<typeof openKeptApp>>) =>
  app.query(
    `SELECT title, direction, status, amount, due_on, occurred_on, next_occurrence_created
      FROM entries ORDER BY due_on, direction`,
  );

/** The app with `u1` or its like open, where only Auto-pay writes a Posted row and is refused. */
export async function openWithKeptRun(rows: readonly Entry[], seed: readonly Statement[] = []) {
  const app = await openKeptApp('/entries/u1', [
    ...seed,
    ...entrySeed(rows),
    setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
  ]);
  app.refuseOnly('posted');
  if (rows[0]?.id === 'u1') await editor('Edit entry');
  await vi.waitFor(() => {
    expect(app.unsaved()).toBe(1);
  });
  await app.settle();
  expect(await app.query("SELECT id FROM entries WHERE status <> 'scheduled'")).toEqual([]);
  return app;
}
