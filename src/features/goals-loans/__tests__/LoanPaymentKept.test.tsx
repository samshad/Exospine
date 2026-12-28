import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accountLoan, installments, lent, openLoanDialog, paidRow } from './loan-dialog-host';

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

const LATE_SETTLED = 'This payment was not recorded. This loan is already settled.';
const LINE = '1 change not saved. Retrying…';

/** Opens the dialog, presses `button` with `amount` while storage refuses writes, and waits for the line. */
async function keptPress(
  mode: 'pay' | 'more',
  loan: Parameters<typeof openLoanDialog>[1],
  button: string,
  amount = '10',
) {
  const host = await openLoanDialog(mode, loan);
  const field = await screen.findByLabelText('Amount');
  await host.user.clear(field);
  await host.user.type(field, amount);
  await host.breakWrites();
  const save = screen.getByRole('button', { name: button });
  await host.user.click(save);
  expect(await within(screen.getByRole('dialog')).findByText(LINE)).toBeVisible();
  /**
   * Storage works again: the first write drops the fault, the second one retries what waits.
   * `elsewhere` is what another tab wrote before that.
   */
  const recover = (elsewhere: ReturnType<typeof paidRow> = []) =>
    act(async () => {
      await host.write([{ sql: 'DROP TRIGGER no_entries' }, ...elsewhere]);
      await host.write([]);
    });
  const rowsOf = async (kind: string) =>
    (await host.rows()).filter((row) => row.kind === kind && row.status === 'posted');
  return { ...host, save, recover, rowsOf };
}

describe('A Loan dialog whose write is kept', () => {
  it.each([
    ['a Flexible Loan', lent()],
    ['an Installments Loan', installments()],
  ])('records one payment on %s however often Save is pressed, then closes', async (_, loan) => {
    const { user, save, recover, rowsOf } = await keptPress('pay', loan, 'Collect');
    expect(save).toBeDisabled();
    await user.click(save);
    await user.type(screen.getByLabelText('Amount'), '{Enter}');
    await recover();
    expect(await screen.findByText('The dialog closed')).toBeVisible();
    expect(await rowsOf('loan-payment')).toHaveLength(1);
    // A payment that lands late stays quiet.
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect(screen.queryByText(/Already paid/)).toBeNull();
  });

  it.each(['Cancel', 'Close', 'Escape'])(
    '%s still closes it, and it lands quietly',
    async (way) => {
      const { user, recover, rowsOf } = await keptPress('pay', lent(), 'Collect');
      if (way === 'Escape') await user.keyboard('{Escape}');
      else await user.click(screen.getByRole('button', { name: way }));
      expect(await screen.findByText('The dialog closed')).toBeVisible();
      await recover();
      await waitFor(async () => {
        expect(await rowsOf('loan-payment')).toHaveLength(1);
      });
      expect(screen.queryByText('Payment recorded')).toBeNull();
      expect(screen.queryByText(/not recorded/)).toBeNull();
    },
  );

  it('a payment that lands after Cancel leaves the dialog opened since open', async () => {
    const { user, recover, rowsOf } = await keptPress('pay', lent(), 'Collect');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Open again' }));
    await user.type(await screen.findByLabelText('Amount'), '20');
    await recover();
    await waitFor(async () => {
      expect(await rowsOf('loan-payment')).toHaveLength(1);
    });
    // The refresh after the late save has been drawn.
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.queryByText('The dialog closed')).toBeNull();
    expect(screen.getByLabelText('Amount')).toHaveValue('20');
  });

  it('one refused late says that it was not recorded, and why', async () => {
    const { user, recover, rowsOf } = await keptPress('pay', installments(), 'Collect', '1000');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    // Another tab settles the Loan before this payment is written.
    await recover(paidRow(installments(), 100000));
    expect(await screen.findByText(LATE_SETTLED)).toBeVisible();
    expect(await rowsOf('loan-payment')).toHaveLength(1);
  });

  it('Lend more keeps Save off too, and works again once the write is given up', async () => {
    const { stop, save } = await keptPress('more', lent(), 'Lend more');
    expect(save).toBeDisabled();
    act(stop);
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    expect(screen.queryByText(LINE)).toBeNull();
    expect(screen.queryByText('The dialog closed')).toBeNull();
  });

  it('Lend more writes one row and closes once it is saved', async () => {
    const { user, save, recover, rowsOf } = await keptPress('more', lent(), 'Lend more');
    await user.click(save);
    await recover();
    expect(await screen.findByText('The dialog closed')).toBeVisible();
    expect(await rowsOf('loan-principal')).toHaveLength(2);
  });
});

/** Types $880.00 with $46.67 under Transport and presses Pay while storage refuses writes. */
async function keptInterest() {
  const loan = accountLoan({ principal: 100000 as never });
  const host = await openLoanDialog('pay', loan);
  await host.user.type(await screen.findByLabelText('Amount'), '880');
  await host.user.type(screen.getByLabelText('Interest or fees in this payment'), '46.67');
  await host.user.click(screen.getByRole('button', { name: 'Transport' }));
  await host.breakWrites();
  const save = screen.getByRole('button', { name: 'Pay' });
  await host.user.click(save);
  expect(await within(screen.getByRole('dialog')).findByText(LINE)).toBeVisible();
  const recover = (elsewhere: ReturnType<typeof paidRow> = []) =>
    act(async () => {
      await host.write([{ sql: 'DROP TRIGGER no_entries' }, ...elsewhere]);
      await host.write([]);
    });
  return { ...host, loan, save, recover };
}

describe('a kept payment with interest (#811)', () => {
  it('stores nothing until storage works, then one payment with all its parts', async () => {
    const { user, save, recover, rows, loanCategory } = await keptInterest();
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(0);
    expect(await loanCategory()).toBeNull();
    expect(screen.getByLabelText('Amount')).toHaveValue('880');
    expect(screen.getByLabelText('Interest or fees in this payment')).toHaveValue('46.67');
    expect(save).toBeDisabled();
    await user.click(save);
    await recover();
    expect(await screen.findByText('The dialog closed')).toBeVisible();
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toMatchObject([
      { amount: 88000, loan_interest_amount: 4667, category_id: 'cat-transport' },
    ]);
    expect(await loanCategory()).toBe('cat-transport');
  });

  it('keeps Pay off in a dialog opened again while the first is not settled', async () => {
    const { user, recover, rows } = await keptInterest();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Open again' }));
    await user.type(await screen.findByLabelText('Amount'), '20');
    expect(screen.getByRole('button', { name: 'Pay' })).toBeDisabled();
    await recover();
    await waitFor(async () => {
      expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(1);
    });
  });

  it('says it is more than what is left when another payment came first', async () => {
    const { user, loan, recover, rows } = await keptInterest();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await recover(paidRow(loan, 90000));
    expect(
      await screen.findByText(
        'This payment was not recorded. It is more than what is left on this loan.',
      ),
    ).toBeVisible();
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toMatchObject([
      { amount: 90000, loan_interest_amount: null },
    ]);
  });
});
