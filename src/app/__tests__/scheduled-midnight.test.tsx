import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-14T03:58:00Z')); // Dec 13, 23:58 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

const waiting = (id: string, title: string, dueOn: string) =>
  testEntry({
    id: id as EntryId,
    title,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: dueOn as CivilDate,
    dueOn: dueOn as CivilDate,
  });

describe('Scheduled page rolls over at midnight (story 70)', () => {
  it('moves due later to due today to overdue without a reload', async () => {
    renderApp({
      path: '/entries/scheduled',
      seed: [
        ...ONBOARDED,
        ...entrySeed([waiting('a', 'Gym', '2026-12-14'), waiting('b', 'Rent', '2026-12-13')]),
      ],
    });
    const inGroup = async (name: string) => within(await screen.findByRole('region', { name }));
    expect((await inGroup('Due later')).getByRole('button', { name: /Gym/ })).toBeVisible();
    expect((await inGroup('Due today')).getByRole('button', { name: /Rent/ })).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });

    expect(
      await vi.waitFor(async () =>
        (await inGroup('Due today')).getByRole('button', { name: /Gym/ }),
      ),
    ).toBeVisible();
    expect((await inGroup('Overdue')).getByRole('button', { name: /Rent/ })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Due later' })).toBeNull();
  });
});
