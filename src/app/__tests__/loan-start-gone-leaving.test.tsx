/** Reload, Back and a delete elsewhere around the locked Edit loan form (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHANGED } from './helpers/loan-edit-app';
import {
  carLoan,
  expectLockedAtMarch,
  openForm,
  openStored,
  openWithoutStart,
  readForm,
  storedLoan,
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

const DISCARD = 'Discard changes?';

describe('the locked Edit loan form', () => {
  it('is still locked after a Reload with the form open', async () => {
    const app = await openWithoutStart();
    expectLockedAtMarch(await openForm(app));
    app.reload('/plan/loans/l1/edit');
    expectLockedAtMarch(await readForm(app));
  }, 60_000);

  it('closes on Back with no question while nothing was typed', async () => {
    const app = await openWithoutStart();
    await app.go('/plan/loans/l1');
    expectLockedAtMarch(await openForm(app));
    await app.go(-1);
    expect(screen.queryByRole('dialog', { name: DISCARD })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Edit loan' })).toBeNull();
  }, 60_000);

  it('asks to discard on Back after a new name', async () => {
    const app = await openWithoutStart();
    await app.go('/plan/loans/l1');
    const form = await openForm(app);
    await form.type('Loan name', 'Van loan');
    await app.go(-1);
    expect(await screen.findByRole('dialog', { name: DISCARD })).toBeVisible();
  }, 60_000);
});

describe('the start entry deleted elsewhere while an amount is typed', () => {
  it('locks the field at 200.00 and refuses a new name as changed, writing nothing', async () => {
    const app = await openStored('/plan/loans/l1', carLoan());
    const form = await openForm(app);
    await form.type('Loan amount', '900');
    await app.elsewhere({ sql: "DELETE FROM entries WHERE id = 'start'" });
    expect(await form.form.findByTestId('loan-amount-readonly')).toHaveTextContent('200.00');
    expect(form.amountInput()).toBeNull();
    const before = await storedLoan(app);
    await form.type('Loan name', 'Van loan');
    await form.save();
    expect(await screen.findByText(CHANGED('Van loan'))).toBeVisible();
    expect(await storedLoan(app)).toEqual(before);
  }, 60_000);
});
