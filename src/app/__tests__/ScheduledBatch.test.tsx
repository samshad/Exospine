import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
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
const statuses = async (rows: () => Promise<{ id: unknown; status: unknown }[]>) =>
  (await rows())
    .map((row) => [row.id, row.status])
    .sort((one, two) => String(one[0]).localeCompare(String(two[0])));
const payAllButton = () => screen.findByRole('button', { name: 'Pay all due' });
/** The button once the list has loaded and there is something to pay. */
const payAll = async () => {
  const button = await payAllButton();
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  return button;
};

describe('Pay all due', () => {
  it('pays every kind due today or earlier, dated today, in one go (story 64)', async () => {
    const { user, rows } = openSchedule(
      PATH,
      entrySeed([
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Gym', '2026-12-12', {
          scheduleKind: 'repeating',
          repeatEvery: 1,
          repeatUnit: 'monthly',
          seriesId: 's1',
          seriesOn: day('2026-12-12'),
        }),
        waiting('c', 'Tax', '2026-12-20'),
      ]),
    );
    await user.click(await payAll());
    expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
    await waitFor(async () => {
      const stored = await rows();
      const one = (id: string) => stored.find((row) => row.id === id);
      expect(one('a')).toMatchObject({ status: 'posted', occurred_on: '2026-12-12' });
      expect(one('b')).toMatchObject({ status: 'posted', occurred_on: '2026-12-12' });
      expect(one('c')).toMatchObject({ status: 'scheduled' });
      // The paid Repeating entry's next one waits, so the batch wrote a fourth row.
      expect(stored).toHaveLength(4);
    });
  });

  it('starts one write for a fast second tap, not two (story 64)', async () => {
    const { rows } = openSchedule(
      PATH,
      entrySeed([waiting('a', 'Rent', '2026-12-10'), waiting('b', 'Gym', '2026-12-11')]),
    );
    // Two taps in the same instant, before the first write can finish.
    const button = await payAll();
    act(() => {
      button.click();
      button.click();
    });
    // The button is disabled while the write runs.
    expect(button).toBeDisabled();
    expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
    await waitFor(async () => {
      expect((await statuses(rows)).every(([, status]) => status === 'posted')).toBe(true);
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByText(/Paid 0 entries/)).toBeNull();
  });

  it('says "Paid 1 entry." for one (story 64)', async () => {
    const { user } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    await user.click(await payAll());
    expect(await screen.findByText('Paid 1 entry.')).toBeVisible();
  });

  it('leaves blocked rows waiting and counts them (story 65)', async () => {
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    const archived = testCategory({ id: 'arch' as CategoryId, name: 'Arch', isArchived: true });
    const { user, rows } = openSchedule(PATH, [
      accountStatement(closed),
      ...categorySeed([archived]),
      ...entrySeed([
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Old bill', '2026-12-10', { accountId: closed.id }),
        waiting('c', 'Arch bill', '2026-12-10', { categoryId: archived.id }),
      ]),
    ]);
    await user.click(await payAll());
    expect(await screen.findByText('Paid 1 entry. 2 could not be paid.')).toBeVisible();
    expect(await statuses(rows)).toEqual([
      ['a', 'posted'],
      ['b', 'scheduled'],
      ['c', 'scheduled'],
    ]);
  });

  it('counts a row settled meanwhile as not paid (story 65)', async () => {
    const { user, rows, write } = openSchedule(
      PATH,
      entrySeed([waiting('a', 'Rent', '2026-12-10'), waiting('b', 'Gym', '2026-12-11')]),
    );
    const button = await payAll();
    await screen.findByRole('button', { name: /Gym/ });
    await write("UPDATE entries SET status = 'posted' WHERE id = 'b'");
    await user.click(button);
    expect(await screen.findByText('Paid 1 entry. 1 could not be paid.')).toBeVisible();
    expect(await statuses(rows)).toEqual([
      ['a', 'posted'],
      ['b', 'posted'],
    ]);
  });

  it('is disabled when nothing is due today or earlier (story 66)', async () => {
    openSchedule(PATH, entrySeed([waiting('a', 'Tax', '2026-12-20')]));
    await screen.findByRole('button', { name: /Tax/ });
    expect(await payAllButton()).toBeDisabled();
  });

  it('is disabled on an empty page (story 66)', async () => {
    openSchedule(PATH);
    await screen.findByText('Nothing scheduled. Add a bill or income you expect.');
    expect(await payAllButton()).toBeDisabled();
  });

  it('puts the whole batch back with one Undo, counting what changed since (story 53)', async () => {
    const { user, rows, write } = openSchedule(
      PATH,
      entrySeed(['a', 'b', 'c', 'd', 'e'].map((id) => waiting(id, `Bill ${id}`, '2026-12-10'))),
    );
    await user.click(await payAll());
    expect(await screen.findByText('Paid 5 entries.')).toBeVisible();
    await waitFor(async () => {
      expect((await statuses(rows)).every(([, status]) => status === 'posted')).toBe(true);
    });
    await write("UPDATE entries SET updated_at = updated_at + 5000 WHERE id = 'c'");
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undid 4. 1 changed since.')).toBeVisible();
    expect(await statuses(rows)).toEqual([
      ['a', 'scheduled'],
      ['b', 'scheduled'],
      ['c', 'posted'],
      ['d', 'scheduled'],
      ['e', 'scheduled'],
    ]);
  });
});
