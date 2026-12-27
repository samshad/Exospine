// @vitest-environment jsdom
import { bookSeed, entrySeed, loanRow, loanStatement, testBook, testLoan } from '@/db/testing';
import type { BookId, CategoryId, LoanId, MinorUnits, TaxRate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const files = vi.hoisted(() => [] as string[]);
vi.mock('@/shared/lib/download-csv-from', () => ({
  downloadCsvFrom: async (read: () => Promise<{ csv: string }>) => {
    files.push((await read()).csv);
  },
}));

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const GEAR = testLoan({
  id: 'gear' as LoanId,
  direction: 'borrowed',
  principal: 115000 as MinorUnits,
  bookId: SHOP.id,
  countedCategoryId: 'cat-groceries' as CategoryId,
});
/** The start is the only row of the ledger: 1,150.00 with 150.00 tax. */
const TAX_OFF_SEED = [
  ...ONBOARDED,
  ...bookSeed([SHOP]),
  loanStatement(GEAR),
  ...entrySeed([
    loanRow('gear-start', GEAR.id, 'loan-principal', 115000, {
      title: 'Store account',
      accountId: null,
      bookId: SHOP.id,
      direction: 'inflow',
      occurredOn: '2026-12-01' as never,
      taxRate: 15000 as TaxRate,
      taxAmount: 15000 as MinorUnits,
    }),
  ]),
];
const SEED = [...TAX_OFF_SEED, TAX_ON];

beforeEach(() => {
  startSummaryDay();
  files.length = 0;
});
afterEach(endSummaryDay);

describe('a ledger whose only row is a financed start (#710)', () => {
  it("writes its cost before tax in the Tax Report's Entries file", async () => {
    const { user } = openSummary('/reports/tax?period=month:2026-12-01', SEED);
    const report = await screen.findByRole('region', { name: 'Tax Report' });
    const button = await within(report).findByRole('button', { name: 'Download CSV' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    await user.click(await screen.findByRole('menuitem', { name: 'Entries' }));
    await waitFor(() => {
      expect(files).toHaveLength(1);
    });
    const [head = '', line = ''] = (files[0] ?? '').split(/\r?\n/);
    expect(line.split(',')[head.split(',').indexOf('pre_tax_amount')]).toBe('150.00');
  });

  it.each(['', '&view=compare'])(
    'makes a currency in the Custom Report%s with Tax on and none with Tax off',
    async (view) => {
      const path = `/reports/custom?period=rp-this-month${view}`;
      const on = openSummary(path, SEED);
      expect((await screen.findAllByText(/150\.00/)).length).toBeGreaterThan(0);
      on.unmount();
      openSummary(path, TAX_OFF_SEED);
      expect((await screen.findAllByText(/^No entries|Nothing/)).length).toBeGreaterThan(0);
      expect(screen.queryByText(/0\.00/)).toBeNull();
    },
  );
});
