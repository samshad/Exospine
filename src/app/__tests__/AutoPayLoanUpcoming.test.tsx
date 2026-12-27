import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { utcMillis } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openSchedule } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

// 2026-12-12 11:00 in Halifax (the test device zone).
const width = window.innerWidth;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.innerWidth = 360;
});
afterEach(() => {
  vi.useRealTimers();
  window.innerWidth = width;
});

const now = utcMillis(1);
const seed = (settings: readonly ['upcoming' | 'originalDay', boolean][]) => [
  ...installmentLoanSeed(),
  ...settings.map(([key, value]) => setAutoPaySettingStatement(key, value, now)),
];
const paidDates = async (rows: ReturnType<typeof openSchedule>['rows']) =>
  (await rows())
    .filter((row) => row.status === 'posted' && row.id !== 'i1')
    .map((row) => row.occurred_on);

describe('auto-pay pays a due Installment only with the Upcoming switch on (story 114)', () => {
  it('leaves the loan row waiting with the Upcoming switch off', async () => {
    const app = openSchedule('/', seed([['upcoming', false]]));
    await vi.waitFor(async () => {
      expect((await app.rows()).length).toBeGreaterThan(0);
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(screen.queryByText(/automatically/)).toBeNull();
    expect(await paidDates(app.rows)).toEqual([]);
  });

  it('pays it dated today with the Upcoming switch on and the original-day setting off', async () => {
    const app = openSchedule(
      '/',
      seed([
        ['upcoming', true],
        ['originalDay', false],
      ]),
    );
    expect(await screen.findByText('Paid 1 scheduled entry automatically.')).toBeVisible();
    expect(await paidDates(app.rows)).toEqual(['2026-12-12']);
  });

  it('pays it dated on its due day with the original-day setting on', async () => {
    const app = openSchedule(
      '/',
      seed([
        ['upcoming', true],
        ['originalDay', true],
      ]),
    );
    expect(await screen.findByText('Paid 1 scheduled entry automatically.')).toBeVisible();
    expect(await paidDates(app.rows)).toEqual(['2026-12-05']);
  });
});
