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
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** A Loan of four monthly Installments of 250.00 from 5 Dec 2026, one due before today. */
const seed = (upcomingOn: boolean) => [
  ...installmentLoanSeed(),
  ...(upcomingOn ? [setAutoPaySettingStatement('upcoming', true, utcMillis(1))] : []),
];

describe('auto-pay and Installments (story 114)', () => {
  it('pays the due Installment through the loan rule with the Upcoming switch on', async () => {
    const app = openSchedule('/', seed(true));
    expect(await screen.findByText('Paid 1 scheduled entry automatically.')).toBeInTheDocument();
    const rows = await app.rows();
    expect(rows.filter((row) => row.status === 'posted').map((row) => row.occurred_on)).toEqual([
      '2026-11-01',
      '2026-12-05',
    ]);
    expect(rows.filter((row) => row.status === 'scheduled')).toHaveLength(3);
  });

  it('leaves it waiting with the switch off', async () => {
    const app = openSchedule('/', seed(false));
    await vi.waitFor(async () => {
      expect((await app.rows()).length).toBeGreaterThan(0);
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(screen.queryByText(/automatically/)).toBeNull();
    expect((await app.rows()).filter((row) => row.status === 'scheduled')).toHaveLength(4);
  });
});
