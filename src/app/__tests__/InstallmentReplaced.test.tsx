import { PAYMENT_NOT_RECORDED_TEXT } from '@/domain/loans/loan-pay-text';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { closed, editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const WRONG = /Already paid|Payment recorded/;

/** The named button of the Scheduled page, once it can be pressed. */
async function ready(name: string) {
  const [button] = await screen.findAllByRole('button', { name });
  if (button === undefined) throw new Error(`no ${name}`);
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  return button;
}

describe('An Installment that an edit in another tab replaced', () => {
  it('Pay now says once to look at the payments first, and stores nothing', async () => {
    const { user, rows, editElsewhere } = openSchedule('/entries/scheduled', installmentLoanSeed());
    const button = await ready('Pay now');
    await editElsewhere();
    const before = await rows();
    await user.click(button);
    expect(await screen.findByText(PAYMENT_NOT_RECORDED_TEXT)).toBeVisible();
    expect(screen.getAllByText(PAYMENT_NOT_RECORDED_TEXT)).toHaveLength(1);
    expect(screen.queryByText(WRONG)).toBeNull();
    expect(await rows()).toEqual(before);
  });

  it('Pay all due says it once too, and pays the one now due in its place, once', async () => {
    const { user, rows, editElsewhere } = openSchedule('/entries/scheduled', installmentLoanSeed());
    const button = await ready('Pay all due');
    await editElsewhere();
    const before = await rows();
    await user.click(button);
    expect(await screen.findByText('Paid 1 entry.')).toBeVisible();
    expect(screen.getAllByText(PAYMENT_NOT_RECORDED_TEXT)).toHaveLength(1);
    expect(screen.queryByText(WRONG)).toBeNull();
    const after = await rows();
    const count = (all: typeof after, status: string) =>
      all.filter((row) => row.status === status).length;
    expect(count(after, 'posted')).toBe(count(before, 'posted') + 1);
    expect(count(after, 'scheduled')).toBe(count(before, 'scheduled') - 1);
  });

  it('Mark paid says it once, stores nothing, and closes the editor', async () => {
    const { user, rows, editElsewhere } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /Cash/ }));
    await editElsewhere();
    const before = await rows();
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText(PAYMENT_NOT_RECORDED_TEXT)).toBeVisible();
    // Left open, it would only say that it cannot open the Entry, which never comes back.
    await closed('Edit entry');
    expect(screen.getAllByText(PAYMENT_NOT_RECORDED_TEXT)).toHaveLength(1);
    expect(screen.queryByText(WRONG)).toBeNull();
    expect(await rows()).toEqual(before);
  });
});
