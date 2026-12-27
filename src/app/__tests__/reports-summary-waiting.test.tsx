import { entrySeed, loanRow, loanStatement, testLoan, testTransfer } from '@/db/testing';
import type { CategoryId, CivilDate, CurrencyCode, LoanId, MinorUnits } from '@/domain';
import { DEFAULT_ACCOUNT_ID } from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { waiting } from './helpers/overview-seed';
import {
  block,
  endSummaryDay,
  openSummary,
  row,
  startSummaryDay,
  waitingRow,
} from './helpers/summary-screen';
import { DOLLARS, SUMMARY_SEED } from './helpers/summary-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SAM = 'Sam' as LoanId;
const due = (on: string, over = {}) =>
  ({
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: on as CivilDate,
    dueOn: on as CivilDate,
    ...over,
  }) as const;

/** SUMMARY_SEED plus bills that must not count and ones that must. */
const SEED = [
  ...SUMMARY_SEED,
  ...entrySeed([
    waiting('Refund', {
      ...due('2026-12-22'),
      direction: 'inflow',
      categoryId: 'cat-salary' as CategoryId,
      amount: 5000 as MinorUnits,
    }),
    waiting('UsdBill', {
      ...due('2026-12-10'),
      accountId: DOLLARS,
      currency: 'USD' as CurrencyCode,
      amount: 900 as MinorUnits,
    }),
    ...testTransfer('tw', DEFAULT_ACCOUNT_ID, DOLLARS, {
      ...due('2026-12-10'),
      amount: 7700 as MinorUnits,
    }),
    loanRow('LoanDue', SAM, 'loan-payment', 4400, due('2026-12-10')),
  ]),
];

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

describe('Summary waiting rows', () => {
  it('splits Overdue and Due later by Due date, in and out, and keeps both out of Net', async () => {
    openSummary('/reports/summary', SEED);
    expect(await waitingRow('CAD', 'Overdue')).toBe('Overdue · in $0.00 CAD · out $12.00 CAD');
    expect(await waitingRow('CAD', 'Due later')).toBe('Due later · in $50.00 CAD · out $30.00 CAD');
    expect(await waitingRow('USD', 'Overdue')).toBe('Overdue · in $0.00 USD · out $9.00 USD');
    expect(await row('CAD', 'Net')).toBe(moneyText('Net+$485.00 CAD'));
  });

  it('leaves out waiting Transfers and Loan rows', async () => {
    openSummary('/reports/summary', SEED);
    // $12.00 is the one bill; the $77.00 Transfer and the $44.00 payment would show otherwise.
    expect(await waitingRow('CAD', 'Overdue')).toBe('Overdue · in $0.00 CAD · out $12.00 CAD');
    expect(await waitingRow('USD', 'Overdue')).toBe('Overdue · in $0.00 USD · out $9.00 USD');
  });

  it.each([
    ['Overdue', '?overdue=1'],
    ['Due later', ''],
  ])('opens Scheduled from %s (search "%s")', async (label, search) => {
    const { user, router } = openSummary('/reports/summary', SEED);
    const cad = await block('CAD');
    await user.click(within(cad).getByRole('link', { name: new RegExp(`^${label}`) }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries/scheduled');
    });
    expect(router.state.location.search).toBe(search);
  });

  it('shows the note on the current period and not on a past one', async () => {
    openSummary('/reports/summary', SEED);
    const note =
      "Overdue covers only this period's dates. Every unpaid bill is on the Scheduled page.";
    expect(await screen.findByText(note)).toBeInTheDocument();
  });

  it('hides the note on a past Month', async () => {
    openSummary('/reports/summary?period=2026-11', SEED);
    await screen.findByText('Nov 2026');
    await waitFor(() => {
      expect(screen.queryByText(/Overdue covers only/)).toBeNull();
    });
  });

  it('moves a bill from Due later to Overdue at midnight', async () => {
    startSummaryDay('2026-12-21T03:58:00Z'); // Dec 20, 23:58 in Halifax
    openSummary('/reports/summary', SEED);
    expect(await waitingRow('CAD', 'Due later')).toBe('Due later · in $50.00 CAD · out $30.00 CAD');
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(async () => {
      expect(await waitingRow('CAD', 'Overdue')).toBe('Overdue · in $0.00 CAD · out $42.00 CAD');
    });
    expect(await waitingRow('CAD', 'Due later')).toBe('Due later · in $50.00 CAD · out $0.00 CAD');
  });

  it('rolls the current Month, and Lent follows the new today', async () => {
    startSummaryDay('2027-01-01T03:58:00Z'); // Dec 31, 23:58 in Halifax
    openSummary('/reports/summary', [
      ...SEED,
      ...entrySeed([
        loanRow('PaidNew', SAM, 'loan-payment', 10000, { occurredOn: '2027-01-01' as CivilDate }),
      ]),
    ]);
    expect(await screen.findByText('Dec 2026')).toBeInTheDocument();
    expect(await row('CAD', 'Lent')).toBe('Lent$970.00 CAD');
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await screen.findByText('Jan 2027')).toBeInTheDocument();
    await waitFor(async () => {
      expect(await row('CAD', 'Lent')).toBe('Lent$870.00 CAD');
    });
  });

  it('keeps a picked past Month across midnight', async () => {
    startSummaryDay('2027-01-01T03:58:00Z');
    openSummary('/reports/summary?period=2026-11', SEED);
    expect(await screen.findByText('Nov 2026')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await screen.findByText('Nov 2026')).toBeInTheDocument();
  });

  it.each([
    ['2025-03', 'Lent$500.00 CAD'],
    ['2025-04', 'Lent$300.00 CAD'],
    ['2025', 'Lent$200.00 CAD'],
  ])('shows Lent as still owed at the end of %s', async (period, lent) => {
    const day = (on: string) => on as CivilDate;
    const OLD = 'Old' as LoanId;
    openSummary(`/reports/summary?period=${period}`, [
      ...SEED,
      loanStatement(testLoan({ id: OLD, name: 'Old' })),
      ...entrySeed([
        loanRow('OldLend', OLD, 'loan-principal', 50000, { occurredOn: day('2025-03-10') }),
        loanRow('OldPaid', OLD, 'loan-payment', 20000, { occurredOn: day('2025-04-10') }),
        loanRow('OldPaid2', OLD, 'loan-payment', 10000, { occurredOn: day('2025-05-10') }),
        waiting('AprilBill', { ...due('2025-04-20') }),
      ]),
    ]);
    expect(await row('CAD', 'Lent')).toBe(lent);
  });
});
