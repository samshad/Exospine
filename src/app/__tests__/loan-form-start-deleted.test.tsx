/** The Loan form while the start row is deleted: it speaks wholly of the row that is first now. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { formWithoutStart, lockedAt } from './helpers/loan-start-deleted';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the Loan form while the start row is deleted', () => {
  it('locks the Loan amount at the 200.00 it shows, and writes nothing of it', async () => {
    const form = await formWithoutStart();
    expect(form.lock()).toEqual(lockedAt('200.00'));
    expect(await form.save()).toEqual({ principal: 115000, rows: [['more', 20000, '2026-03-01']] });
  }, 60_000);

  it('locks the date of the row whose amount it shows', async () => {
    const form = await formWithoutStart();
    expect(form.shown()).toEqual({ amount: '200.00', onMarch1: true });
    expect(form.lock()).toEqual(lockedAt('200.00'));
    expect(await form.save()).toEqual({
      principal: 115000,
      rows: [['more', 20000, '2026-03-01']],
    });
  }, 60_000);

  it('leaves the amount, the date and the stored Principal through a new name', async () => {
    const form = await formWithoutStart();
    await form.type('Loan name', 'Van loan');
    expect(await form.save()).toEqual({
      principal: 115000,
      rows: [['more', 20000, '2026-03-01']],
    });
  }, 60_000);
});
