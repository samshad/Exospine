import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installments, lent, openLoanDialog } from './loan-dialog-host';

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

describe('Undo on the payment and add-more toasts (stories 88, 89)', () => {
  it('takes a payment back: the row goes and the waiting Installments return', async () => {
    const { user, rows } = await openLoanDialog('pay', installments());
    const before = (await rows()).filter((row) => row.status === 'scheduled').length;
    await user.type(await screen.findByLabelText('Amount'), '250');
    await user.click(screen.getByRole('button', { name: /^Collect$/ }));
    await screen.findByText('Payment recorded');
    const trimmed = (await rows()).filter((row) => row.status === 'scheduled').length;
    expect(trimmed).toBeLessThan(before);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      const after = await rows();
      expect(after.filter((row) => row.kind === 'loan-payment' && row.status === 'posted')).toEqual(
        [],
      );
      expect(after.filter((row) => row.status === 'scheduled')).toHaveLength(before);
    });
  });

  it('takes a lend-more back: the added Principal row goes', async () => {
    const { user, rows } = await openLoanDialog('more', lent());
    await user.type(await screen.findByLabelText('Amount'), '50');
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    await screen.findByText('Lent more recorded');
    expect((await rows()).filter((row) => row.kind === 'loan-principal')).toHaveLength(2);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      expect((await rows()).filter((row) => row.kind === 'loan-principal')).toHaveLength(1);
    });
  });

  it('says why when the undo is refused', async () => {
    const { user, write } = await openLoanDialog('more', lent());
    await user.type(await screen.findByLabelText('Amount'), '50');
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    await screen.findByText('Lent more recorded');
    await write([
      {
        sql: "DELETE FROM entries WHERE kind = 'loan-principal' AND id != 'principal-1'",
        params: [],
      },
    ]);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. It was already undone.")).toBeVisible();
  });

  it('says nothing was changed when the undo write fails', async () => {
    const { user, rows, stop } = await openLoanDialog('more', lent());
    await user.type(await screen.findByLabelText('Amount'), '50');
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    await screen.findByText('Lent more recorded');
    stop();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Nothing was changed.")).toBeVisible();
    expect((await rows()).filter((row) => row.kind === 'loan-principal')).toHaveLength(2);
  });
});
