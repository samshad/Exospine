// @vitest-environment jsdom
import type * as db from '@/db';
import { bookSeed, entrySeed, loanRow, loanStatement, testBook, testLoan } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  EMPTY_FILTER,
  filterToSearch,
  type LoanId,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import { clearMediaWidth, mockMediaWidth } from '@/test/mock-media-width';
import { moneyText } from '@/test/money-text';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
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

const failing = vi.hoisted(() => ({ starts: false }));
vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof db>();
  return {
    ...actual,
    // The ledger's read of the financed starts fails while set.
    useFilteredEntries: vi.fn((...args: Parameters<typeof actual.useFilteredEntries>) => {
      const read = actual.useFilteredEntries(...args);
      return failing.starts && args[0].taxedOnly
        ? { ...read, data: undefined, isError: true, isSuccess: false }
        : read;
    }),
  };
});

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const BUY = 'cat-groceries' as CategoryId;
const GEAR = testLoan({
  id: 'gear' as LoanId,
  name: 'Gear',
  direction: 'borrowed',
  principal: 115000 as MinorUnits,
  bookId: SHOP.id,
  countedCategoryId: BUY,
});
const SEED = [
  ...ONBOARDED,
  TAX_ON,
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
    dec('Buy', '2026-12-02', {
      bookId: SHOP.id,
      categoryId: BUY,
      amount: 11300 as MinorUnits,
      taxRate: 13000 as TaxRate,
      taxAmount: 1300 as MinorUnits,
    }),
  ]),
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
  window.sessionStorage.setItem(
    'reports-ledger:k1',
    JSON.stringify({
      scope: null,
      panel: filterToSearch({ ...EMPTY_FILTER, categoryIds: [BUY] }),
      minAmount: '',
      maxAmount: '',
      basis: 'pre-tax',
    }),
  );
  files.length = 0;
  failing.starts = false;
});
afterEach(() => {
  vi.useRealTimers();
  clearMediaWidth();
});

async function open(seed = SEED, entries = '2 entries, before tax') {
  renderApp({ path: '/reports/monthly-ledger?month=2026-12', historyKey: 'k1', seed });
  await screen.findByRole('heading', {
    name: `December 2026 Monthly Spending List (${entries})`,
  });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}
const summary = () => screen.getByRole('group', { name: 'Summary' }).textContent;
const card = (title: string) => screen.getByText(title).closest('button') as HTMLElement;

describe('a financed start in the Monthly Ledger under a Category filter (#710)', () => {
  it('lowers the cost by 150.00 in the cards, in the totals and in the CSV', async () => {
    mockMediaWidth(360);
    const user = await open();
    await waitFor(() => {
      expect(card('Store account')).toHaveTextContent('Tax paid $150.00 CAD');
    });
    expect(card('Store account')).toHaveTextContent(moneyText('+$150.00 CAD'));
    // 100.00 of the purchase less the 150.00.
    expect(summary()).toContain('50.00');
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(files).toHaveLength(1);
    });
    expect(files[0]).toContain('Store account');
  });

  it('is found by no Category while Tax is off, in the list, the count and the CSV', async () => {
    mockMediaWidth(360);
    const seed = SEED.filter((statement) => statement !== TAX_ON);
    const user = await open(seed, '1 entry');
    expect(await screen.findByText('Buy')).toBeInTheDocument();
    expect(screen.queryByText('Store account')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(files).toHaveLength(1);
    });
    expect(files[0]).not.toContain('Store account');
  });

  it('shows the error, never the full amount, while the read of the starts fails', async () => {
    mockMediaWidth(360);
    failing.starts = true;
    renderApp({ path: '/reports/monthly-ledger?month=2026-12', historyKey: 'k1', seed: SEED });
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText('Store account')).toBeNull();
  });
});
