import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
  testTransfer,
} from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const waiting = (id: string, title: string, dueOn: string, over = {}) =>
  testEntry({
    id: id as EntryId,
    title,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    ...over,
  });
const PATH = '/entries/scheduled';
const rowOf = async (name: RegExp) => {
  const button = await screen.findByRole('button', { name });
  const row = button.closest('li');
  if (row === null) throw new Error('no row');
  return within(row);
};
const statuses = async (rows: () => Promise<{ id: unknown; status: unknown }[]>) =>
  (await rows())
    .map((row) => [row.id, row.status])
    .sort((one, two) => String(one[0]).localeCompare(String(two[0])));

describe('Scheduled row actions', () => {
  it('pays an Outflow today with "Marked paid." and Undo puts it back (story 60)', async () => {
    const { user, rows } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    await user.click((await rowOf(/Rent/)).getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    await waitFor(async () => {
      expect(await rows()).toMatchObject([{ status: 'posted', occurred_on: '2026-12-12' }]);
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([['a', 'scheduled']]);
    });
  });

  it('offers Receive for an Inflow and says "Marked received." (story 60)', async () => {
    const { user, rows } = openSchedule(
      PATH,
      entrySeed([waiting('a', 'Salary', '2026-12-10', { direction: 'inflow' })]),
    );
    const row = await rowOf(/Salary/);
    expect(row.queryByRole('button', { name: 'Pay now' })).toBeNull();
    await user.click(row.getByRole('button', { name: 'Receive' }));
    expect(await screen.findByText('Marked received.')).toBeVisible();
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([['a', 'posted']]);
    });
  });

  it('pays both halves of a Transfer from its one row (story 60)', async () => {
    const savings = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
    const halves = testTransfer('t', 'default' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-10'),
      occurredOn: day('2026-12-10'),
    });
    const { user, rows } = openSchedule(PATH, [accountStatement(savings), ...entrySeed(halves)]);
    const row = await screen.findByRole('button', { name: /Transfer/ });
    const item = row.closest('li');
    if (item === null) throw new Error('no row');
    await user.click(within(item).getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([
        ['t-in', 'posted'],
        ['t-out', 'posted'],
      ]);
    });
  });

  it('skips with "Skipped." and Undo puts it back (story 61)', async () => {
    const { user, rows } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    await user.click((await rowOf(/Rent/)).getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Skipped.')).toBeVisible();
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([['a', 'skipped']]);
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([['a', 'scheduled']]);
    });
  });

  it('skips both halves of a Transfer (story 61)', async () => {
    const savings = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
    const halves = testTransfer('t', 'default' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-10'),
      occurredOn: day('2026-12-10'),
    });
    const { user, rows } = openSchedule(PATH, [accountStatement(savings), ...entrySeed(halves)]);
    const item = (await screen.findByRole('button', { name: /Transfer/ })).closest('li');
    if (item === null) throw new Error('no row');
    await user.click(within(item).getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Skipped.')).toBeVisible();
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([
        ['t-in', 'skipped'],
        ['t-out', 'skipped'],
      ]);
    });
  });

  it('refuses a row whose Category is archived and writes nothing (story 74)', async () => {
    const archived = testCategory({ id: 'old' as CategoryId, name: 'Old', isArchived: true });
    const { user, rows } = openSchedule(PATH, [
      ...categorySeed([archived]),
      ...entrySeed([waiting('a', 'Rent', '2026-12-10', { categoryId: archived.id })]),
    ]);
    const row = await rowOf(/Rent/);
    await user.click(row.getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText("Couldn't pay. Its category is archived.")).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText("Couldn't skip. Its category is archived.")).toBeVisible();
    expect(await statuses(rows)).toEqual([['a', 'scheduled']]);
  });

  it('says "Already paid." and refreshes when another tab paid it (story 75)', async () => {
    const { user, rows, write } = openSchedule(
      PATH,
      entrySeed([waiting('a', 'Rent', '2026-12-10')]),
    );
    const row = await rowOf(/Rent/);
    await write("UPDATE entries SET status = 'posted' WHERE id = 'a'");
    await user.click(row.getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('Already paid.')).toBeVisible();
    expect(await rows()).toMatchObject([{ status: 'posted', occurred_on: '2026-12-10' }]);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Rent/ })).toBeNull();
    });
  });

  it('says "Already skipped." when it was skipped meanwhile (story 75)', async () => {
    const { user, write } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    const row = await rowOf(/Rent/);
    await write("UPDATE entries SET status = 'skipped' WHERE id = 'a'");
    await user.click(row.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Already skipped.')).toBeVisible();
  });
});
