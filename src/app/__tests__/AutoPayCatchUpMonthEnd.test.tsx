import { entrySeed } from '@/db/testing';
import type { MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sub } from './helpers/auto-pay-rows';
import { openSchedule } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

// 2026-04-12 12:00 in Halifax.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-04-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('auto-pay catches up a monthly charge due on the 31st', () => {
  it('posts each month end at the same amount and schedules 30 April', async () => {
    const gym = sub('gym', '2026-01-31', { seriesDay: 31, amount: 4500 as MinorUnits });
    const app = openSchedule('/', entrySeed([gym]));
    expect(await screen.findByText('Paid 3 scheduled entries automatically.')).toBeInTheDocument();

    const rows = [...(await app.rows())].sort((a, b) =>
      String(a.due_on).localeCompare(String(b.due_on)),
    );
    expect(rows.map((row) => [row.status, row.due_on, row.occurred_on, row.amount])).toEqual([
      ['posted', '2026-01-31', '2026-01-31', 4500],
      ['posted', '2026-02-28', '2026-02-28', 4500],
      ['posted', '2026-03-31', '2026-03-31', 4500],
      ['scheduled', '2026-04-30', '2026-04-30', 4500],
    ]);
  });
});
