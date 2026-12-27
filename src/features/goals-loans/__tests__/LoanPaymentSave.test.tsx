import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lent, openLoanDialog } from './loan-dialog-host';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('A payment that cannot be saved', () => {
  it('keeps the dialog open and says nothing was changed under the amount', async () => {
    const { user, stop, rows } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(screen.getByLabelText('Amount'), '10');
    stop();
    await user.click(screen.getByRole('button', { name: /^Collect$/ }));
    expect(
      await screen.findByText("Couldn't record the payment. Nothing was changed."),
    ).toBeVisible();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect(screen.queryByText('The dialog closed')).toBeNull();
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(0);
  });

  it("shows the failure text only when the write refuses what the dialog's check let through", async () => {
    const { user, archiveUnseen, rows } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(screen.getByLabelText('Amount'), '10');
    await archiveUnseen();
    await user.click(screen.getByRole('button', { name: /^Collect$/ }));
    expect(
      await screen.findByText("Couldn't record the payment. Nothing was changed."),
    ).toBeVisible();
    expect(screen.queryByText('The dialog closed')).toBeNull();
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(0);
  });

  it('stays open and quiet while the Save Tracker retries the payment', async () => {
    const { user, breakWrites, stop } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(screen.getByLabelText('Amount'), '10');
    await breakWrites();
    await user.click(screen.getByRole('button', { name: /^Collect$/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: /^Collect$/ })).toBeDisabled();
    expect(screen.getByRole('dialog', { name: 'Collect payment' })).toBeVisible();
    expect(screen.queryByText('The dialog closed')).toBeNull();
    expect(screen.queryByText("Couldn't record the payment. Nothing was changed.")).toBeNull();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    // Given up, so that the Loan is not held for the next test.
    act(stop);
  });

  it('drops the failure line once the amount is changed', async () => {
    const { user, stop } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(screen.getByLabelText('Amount'), '10');
    stop();
    await user.click(screen.getByRole('button', { name: /^Collect$/ }));
    const failed = "Couldn't record the payment. Nothing was changed.";
    await screen.findByText(failed);
    await user.type(screen.getByLabelText('Amount'), '5');
    expect(screen.queryByText(failed)).toBeNull();
  });
});
