/**
 * Mark paid in the editor while an edit gets to storage first (QA facts R2-1, 1): the person reads
 * that nothing was changed, and the bill still waits. The bill is 45.00 monthly, due 5 Dec.
 */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { press, queryEditor } from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

const FAILED = "Couldn't mark it paid. Nothing was changed.";

beforeEach(() => {
  startClock();
  vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const SEED = entrySeed([
  testEntry({
    id: 'e1' as EntryId,
    title: 'Bill',
    amount: 4500 as MinorUnits,
    status: 'scheduled',
    scheduleKind: 'repeating',
    occurredOn: day('2026-12-05'),
    dueOn: day('2026-12-05'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 'e1',
    seriesDay: 5,
  }),
  testEntry({ id: 'other' as EntryId, title: 'Other', amount: 777 as MinorUnits }),
]);

async function openBill() {
  const app = await openKeptApp('/entries/e1', SEED);
  await screen.findByRole('dialog', { name: 'Edit entry' });
  await screen.findByLabelText('Amount');
  await app.settle();
  const stored = () =>
    app.query<{ amount: number; status: string; updated_at: number }>(
      'SELECT id, amount, status, updated_at FROM entries ORDER BY id',
    );
  return { app, stored };
}

describe('Mark paid that an edit gets ahead of', () => {
  it('says that nothing was changed, never "Marked paid.", and the bill waits', async () => {
    const { app, stored } = await openBill();
    const before = await stored();
    const release = app.hold();
    const pressedAt = Date.now();

    await press(app, 'Mark paid');
    // The press has read the bill and its write waits: nothing is stored yet.
    expect(await stored()).toEqual(before);
    expect(screen.queryByText(FAILED)).toBeNull();
    const later = pressedAt + 60_000;
    await app.meanwhile([
      {
        sql: 'UPDATE entries SET amount = 5000, updated_at = ? WHERE id = ?',
        params: [later, 'e1'],
      },
    ]);
    release();

    expect(await screen.findByText(FAILED)).toBeVisible();
    await app.settle();
    expect(screen.queryByText('Marked paid.')).toBeNull();
    expect(await stored()).toMatchObject([
      { id: 'e1', amount: 5000, status: 'scheduled', updated_at: later },
      { id: 'other', amount: 777, status: 'posted' },
    ]);
    expect(await stored()).toHaveLength(2);
  });

  it('with no edit between (twin): it says "Marked paid." and pays once', async () => {
    const { app, stored } = await openBill();
    const release = app.hold();

    await press(app, 'Mark paid');
    release();

    expect(await screen.findByText('Marked paid.')).toBeVisible();
    await app.settle();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(queryEditor()).toBeNull();
    expect(await stored()).toMatchObject([
      { id: 'e1', amount: 4500, status: 'posted' },
      { amount: 4500, status: 'scheduled' },
      { id: 'other', amount: 777, status: 'posted' },
    ]);
    expect(await stored()).toHaveLength(3);
  });
});
