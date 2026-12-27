import { entrySeed } from '@/db/testing';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stateOf, sub } from './helpers/auto-pay-rows';
import { openSchedule } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

// 2026-12-12 11:00 in Halifax.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const returnToTab = () => {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

describe('auto-pay catches up missed periods (stories 106, 107)', () => {
  it('pays each missed month one by one: three charges make three paid entries', async () => {
    const app = openSchedule('/', entrySeed([sub('phone', '2026-10-05')]));
    expect(await screen.findByText('Paid 3 scheduled entries automatically.')).toBeInTheDocument();
    expect(stateOf(await app.rows())).toEqual([
      'posted 2026-10-05',
      'posted 2026-11-05',
      'posted 2026-12-05',
      'scheduled 2027-01-05',
    ]);
  });

  it('stops at 3660 periods, leaves the rest waiting and the next run carries on', async () => {
    const app = openSchedule(
      '/',
      entrySeed([sub('daily', '2016-01-01', { repeatUnit: 'daily', seriesDay: null })]),
    );
    expect(
      await screen.findByText('Paid 3660 scheduled entries automatically.'),
    ).toBeInTheDocument();
    const first = await app.rows();
    expect(first.filter((row) => row.status === 'posted')).toHaveLength(3660);
    expect(first.filter((row) => row.status === 'scheduled')).toHaveLength(1);
    expect(first.find((row) => row.status === 'scheduled')?.due_on).toBe('2026-01-08');

    returnToTab();
    expect(
      await screen.findByText(/^Paid \d+ scheduled entries automatically\.$/),
    ).toBeInTheDocument();
    const second = await app.rows();
    expect(second.filter((row) => row.status === 'scheduled')).toHaveLength(1);
    expect(second.find((row) => row.status === 'scheduled')?.due_on).toBe('2026-12-13');
    expect(new Set(second.map((row) => row.due_on)).size).toBe(second.length);
  });
});
