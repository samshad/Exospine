/** A closed Account, with and without the start entry: which reason Edit loan gives (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closeAccount, CLOSED_TEXT } from './helpers/loan-amount-closed-setup';
import {
  carLoan,
  expectLockedAtMarch,
  FROM_ACCOUNT,
  openForm,
  openStored,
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

describe('Edit loan on a Loan from a closed Account', () => {
  it('gives only the deleted-start reason once the start entry is deleted too', async () => {
    const app = await openWithoutStart(FROM_ACCOUNT);
    await app.elsewhere(closeAccount('acc-bank'));
    const form = await openForm(app);
    expectLockedAtMarch(form);
    expect(form.form.queryByText(CLOSED_TEXT)).toBeNull();
  }, 60_000);

  it('gives the closed-Account reason and an open Start date while the start is there', async () => {
    const app = await openStored('/plan/loans/l1', carLoan(FROM_ACCOUNT));
    await screen.findByRole('heading', { name: 'Car loan' });
    await app.elsewhere(closeAccount('acc-bank'));
    const form = await openForm(app);
    expect(form.form.getByText(CLOSED_TEXT)).toBeVisible();
    expect(form.locked()).toHaveTextContent(/1,?150\.00/);
    expect(form.amountInput()).toBeNull();
    expect(form.startDate()).toHaveTextContent('Jan 10, 2026');
    expect(form.dateInput()).toBeEnabled();
    expect(form.reasons()).toEqual([]);
  }, 60_000);
});
