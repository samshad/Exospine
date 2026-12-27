/** A paid or skipped Entry stored with a schedule but no Due date, in the editor (#700). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, Entry, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const row = (over: Partial<Entry>) =>
  testEntry({
    id: 'p1' as EntryId,
    title: 'Rent',
    status: 'posted',
    occurredOn: '2026-12-05' as CivilDate,
    dueOn: null,
    scheduleKind: 'upcoming',
    ...over,
  });

const SERIES = {
  scheduleKind: 'subscription',
  repeatEvery: 1,
  repeatUnit: 'monthly',
} as const;

it.each([
  { name: 'a paid Upcoming Entry without a Due date', over: {} },
  { name: 'a skipped Upcoming Entry without a Due date', over: { status: 'skipped' } as const },
  { name: 'a paid Subscription without a Due date', over: SERIES },
  {
    name: 'a paid Subscription with a Due date and no Series id',
    over: { ...SERIES, dueOn: '2026-12-05' as CivilDate },
  },
])('$name saves a new title and nothing else', async ({ over }) => {
  const { user, rows } = openSchedule('/entries/p1', entrySeed([row(over)]));
  const dialog = await editor('Edit entry');
  const [before] = await rows();
  const title = await within(dialog).findByLabelText('Title (optional)');
  await user.clear(title);
  await user.type(title, 'Office rent');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await vi.waitFor(async () => {
    const said = screen.queryByText('Pick a date after today for an Upcoming entry.');
    const [first] = await rows();
    expect(said !== null || first?.title === 'Office rent').toBe(true);
  });
  expect(screen.queryByText('Pick a date after today for an Upcoming entry.')).toBeNull();
  await closed('Edit entry');
  expect(await rows()).toEqual([{ ...before, title: 'Office rent' }]);
});
