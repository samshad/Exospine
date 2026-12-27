import { failReads, PAYMENT_CHECK } from '@/db/testing';
import { act, screen, waitFor } from '@testing-library/react';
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

const UNCHECKED =
  "Couldn't check if this payment was saved. Look at your payments before you record it again.";
/** The read of a Loan's waiting Installments, and no other. */
const INSTALLMENT_LIST = 'SELECT id, kind, amount, occurred_on,';

describe('Record payment while a read is slow or fails', () => {
  it('cannot be saved before the Installments have loaded; then it pays the first one', async () => {
    let answer: () => void = () => undefined;
    const slow = new Promise<void>((go) => {
      answer = go;
    });
    const { user, rows } = await openLoanDialog('pay', installments(), {
      onClient: (client) => {
        const query = client.query.bind(client);
        client.query = async (sql, params) => {
          if (sql.includes(INSTALLMENT_LIST)) await slow;
          return query(sql, params);
        };
      },
    });
    const save = await screen.findByRole('button', { name: 'Collect' });
    // Long enough for every other read to answer.
    await act(() => new Promise<void>((go) => setTimeout(go, 200)));
    expect(save).toBeDisabled();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    act(answer);
    await user.type(await screen.findByLabelText('Amount'), '250');
    await user.click(screen.getByRole('button', { name: 'Collect' }));
    expect(await screen.findByText('The dialog closed')).toBeVisible();
    const waiting = (await rows()).filter((row) => row.status === 'scheduled');
    expect(waiting.map((row) => row.occurred_on)).toEqual([
      '2027-02-10',
      '2027-03-10',
      '2027-04-10',
    ]);
  });

  it('says that the loan could not be loaded when the Installments cannot be read', async () => {
    await openLoanDialog('pay', installments(), {
      onClient: (client) => failReads(client, INSTALLMENT_LIST, Infinity),
    });
    expect(await screen.findByText('Could not load this loan.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Collect' })?.hasAttribute('disabled')).not.toBe(
      false,
    );
  });

  it('Lend more does not need the Installments', async () => {
    const { user } = await openLoanDialog('more', lent(), {
      onClient: (client) => failReads(client, INSTALLMENT_LIST, Infinity),
    });
    await user.type(await screen.findByLabelText('Amount'), '10');
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    expect(await screen.findByText('The dialog closed')).toBeVisible();
  });

  it('closes and says to look first when the payment was saved but could not be checked', async () => {
    const { user, rows } = await openLoanDialog('pay', installments(), {
      onClient: (client) => failReads(client, PAYMENT_CHECK, 3),
    });
    await user.type(await screen.findByLabelText('Amount'), '250');
    await user.click(screen.getByRole('button', { name: 'Collect' }));
    await waitFor(
      () => {
        expect(screen.getByText('The dialog closed')).toBeVisible();
      },
      { timeout: 4000 },
    );
    expect(await screen.findByText(UNCHECKED)).toBeVisible();
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    const paid = (await rows()).filter(
      (row) => row.kind === 'loan-payment' && row.status === 'posted',
    );
    expect(paid).toHaveLength(1);
  });
});
