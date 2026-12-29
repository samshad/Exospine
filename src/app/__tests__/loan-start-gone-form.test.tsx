/** Edit loan once the start entry is deleted: the amount and the Start date are locked (#700). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  deleteInEntries,
  expectLockedAtMarch,
  FROM_ACCOUNT,
  openForm,
  openWithoutStart,
} from './helpers/loan-start-gone';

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

describe.each([
  ['a Loan with no Account', {}],
  ['a Loan from an Account', FROM_ACCOUNT],
])('Edit loan on %s whose start entry was deleted in Entries', (_, plan) => {
  it('shows 200.00 and March 1, both locked, with the reason at both places', async () => {
    const app = await openWithoutStart(plan);
    expectLockedAtMarch(await openForm(app));
  }, 60_000);

  it('has an editable amount and date once no Principal entry is left', async () => {
    const app = await openWithoutStart(plan);
    await deleteInEntries(app, 'more');
    expect(await app.query(`SELECT id FROM entries WHERE kind = 'loan-principal'`)).toEqual([]);
    const form = await openForm(app);
    expect(form.locked()).toBeNull();
    expect(form.amountInput()).toBeEnabled();
    expect(form.dateInput()).toBeEnabled();
    expect(form.reasons()).toEqual([]);
  }, 60_000);
});
