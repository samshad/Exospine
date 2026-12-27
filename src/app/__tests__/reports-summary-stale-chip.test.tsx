import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import type { AccountId, BookId, BookScope, MinorUnits } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dec } from './helpers/ledger-seed';
import { block, endSummaryDay, openSummary, row, startSummaryDay } from './helpers/summary-screen';
import { SUMMARY_SEED } from './helpers/summary-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const TILL = 'acc-till' as AccountId;
const BUSINESS: BookScope = { kind: 'one', bookId: SHOP.id };
const HOME: BookScope = { kind: 'one', bookId: 'home' as BookId };
const SEED = [
  ...SUMMARY_SEED,
  ...bookSeed([SHOP]),
  accountStatement(testAccount({ id: TILL, name: 'Till', defaultBookId: SHOP.id, sortOrder: 3 })),
  ...entrySeed([
    dec('Paint', '2026-12-04', { bookId: SHOP.id, accountId: TILL, amount: 400 as MinorUnits }),
  ]),
];

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

const setScope = (scope: BookScope) => {
  act(() => {
    useBookScopeStore.setState({ scope });
  });
};

describe('Summary with a chosen Account that has no chip in the Book scope', () => {
  it('ignores it after the top bar moves to another Book', async () => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const { user } = openSummary('/reports/summary', SEED);
    await block('CAD');
    setScope(BUSINESS);
    const accounts = await screen.findByRole('group', { name: 'Accounts' });
    await user.click(await within(accounts).findByRole('button', { name: /^Till/ }));
    await waitFor(async () => {
      expect(await row('CAD', 'Expense')).toBe('Expense$4.00 CAD');
    });

    setScope(HOME);
    await waitFor(async () => {
      expect(await row('CAD', 'Expense')).toBe('Expense$15.00 CAD');
    });
    const homeAccounts = await screen.findByRole('group', { name: 'Accounts' });
    expect(within(homeAccounts).getByRole('button', { name: 'All accounts' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await row('CAD', 'Lent')).toBe('Lent$970.00 CAD');
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    expect(download.mock.calls[0]?.[0]).not.toContain('_filtered');
  });

  it('gives the unnarrowed Summary for an address naming another Book Account', async () => {
    openSummary('/reports/summary?accounts=acc-till', SEED);
    await block('CAD');
    setScope(HOME);
    await waitFor(async () => {
      expect(await row('CAD', 'Expense')).toBe('Expense$15.00 CAD');
    });
    expect(await row('CAD', 'Lent')).toBe('Lent$970.00 CAD');
  });
});
