import { entrySeed, loanRow, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, CivilDate, LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { block, endSummaryDay, openSummary, row, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const LOAN = 'Car' as LoanId;
// The Loan was created with "Not from any account" and "Count payments under" Groceries (ADR 0036), so
// its payments carry no Account and that Category.
const SEED = [
  ...ONBOARDED,
  loanStatement(
    testLoan({
      id: LOAN,
      name: 'Car',
      direction: 'borrowed',
      countedCategoryId: 'cat-groceries' as CategoryId,
    }),
  ),
  ...entrySeed([
    loanRow('Start', LOAN, 'loan-principal', 100000, {
      accountId: null,
      occurredOn: '2026-12-01' as CivilDate,
    }),
    loanRow('Instalment', LOAN, 'loan-payment', 25000, {
      accountId: null,
      categoryId: 'cat-groceries' as CategoryId,
      occurredOn: '2026-12-08' as CivilDate,
    }),
  ]),
];

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

describe('A No-account Loan payment with a counted Category', () => {
  it('shows in the Monthly Ledger', async () => {
    openSummary('/reports?month=2026-12', SEED);
    const table = await screen.findByRole('table');
    const line = (await within(table).findByText('Loan payment')).closest('tr');
    expect(line).not.toBeNull();
    expect(line?.textContent).toContain('250.00');
    const totals = await screen.findByRole('group', { name: 'Summary' });
    expect(within(totals).getByText(/Expense/).parentElement?.textContent).toContain('250.00');
  });

  it('counts in Summary Expense, and the Loan principal does not', async () => {
    openSummary('/reports/summary', SEED);
    await block('CAD');
    expect(await row('CAD', 'Expense')).toBe('Expense$250.00 CAD');
    expect(await row('CAD', 'Income')).toBe('Income$0.00 CAD');
  });
});
