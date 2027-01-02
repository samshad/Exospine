/** #707 rows 14 and 16: Restore after the amount of an account Loan was corrected. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openArchived } from './helpers/archived-loan-edit';
import { itemRow } from './helpers/bin-app';
import {
  accountLoanSeed,
  AMOUNT,
  FOUR,
  holding,
  openAccountLoan,
  stored,
} from './helpers/loan-amount-save-setup';
import { paid } from './helpers/loan-edit-app';
import { pressDelete } from './helpers/press-delete';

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

const TOO_MUCH = 'Restoring this would pay more than is left on the loan.';

type App = Awaited<ReturnType<typeof openAccountLoan>>;

async function correct(app: App, value: string) {
  await app.go('/plan/loans/l1/edit');
  await screen.findByDisplayValue('Car loan');
  await app.settle();
  await app.type(AMOUNT, value);
  await app.save();
  await app.closed();
}

const payments = (app: App) =>
  app.query<{ amount: number }>(
    `SELECT amount FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'`,
  );

/** Presses Restore on the deleted payment in Recently Deleted. */
async function restorePayment(app: App) {
  await app.go('/settings/recently-deleted');
  const row = await itemRow('Payment back');
  await app.user.click(within(row).getByRole('button', { name: 'Restore' }));
  await app.settle();
}

describe('row 14: a payment of 6,000 is deleted, then the amount is corrected', () => {
  it('to 5,000: Restore is refused; to 6,000: it comes back and the Loan is settled', async () => {
    const app = await openAccountLoan({}, [
      ...paid(600000),
      {
        sql: "UPDATE entries SET title = 'Payment back', account_id = 'acc-bank' WHERE id = 'pay-1'",
      },
    ]);
    await app.go('/entries/pay-1');
    const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
    await pressDelete(app.user, editor);
    await app.settle();
    expect(await payments(app)).toEqual([]);

    await correct(app, '5000');
    await restorePayment(app);
    const refused = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(within(refused).getByText(TOO_MUCH)).toBeVisible();
    await app.user.click(within(refused).getByRole('button', { name: 'OK' }));
    expect(await payments(app)).toEqual([]);
    expect(await stored(app)).toEqual(holding(500000, []));

    await correct(app, '6000');
    await restorePayment(app);
    await waitFor(async () => {
      expect(await payments(app)).toEqual([{ amount: 600000 }]);
    });
    expect(await stored(app)).toEqual(holding(600000, []));
    await app.go('/plan/loans/l1');
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$0.00 CAD',
    );
    expect(screen.getByText('100%')).toBeVisible();
  }, 60_000);
});

describe('row 16: an archived account Loan with an Installments count', () => {
  it('nothing waits while archived, and Restore spreads what is left once', async () => {
    // Archived after one payment of 500: no Installment waits, 3 are remembered.
    const app = await openArchived([
      ...accountLoanSeed(FOUR),
      { sql: "DELETE FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'" },
      {
        sql: `UPDATE loans SET is_archived = 1, is_pinned = 0, archived_installment_count = 3
          WHERE id = 'l1'`,
      },
      ...paid(50000),
    ]);
    await app.type(AMOUNT, '5000');
    await app.save();
    await app.closed();
    expect(await stored(app)).toEqual(holding(500000, []));

    expect(await app.restore()).toBe(true);
    expect(await stored(app)).toEqual(holding(500000, [150000, 150000, 150000]));
  });
});
