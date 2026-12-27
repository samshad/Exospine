import { saveKeys } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import { type AccountId, type BookId, buildDeleteBundle, utcMillis } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SAVINGS = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
const PATH = '/reports/custom?period=rp-this-month&accounts=savings&view=list';
const SEED = [...ONBOARDED, ...entrySeed([dec('Coffee', '2026-12-03')])];

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

/** The report at `path` with the Savings Account sitting in Recently Deleted. */
function openWithBinned(path: string) {
  const base = memoryStart([...SEED, accountStatement(SAVINGS)]);
  const start = async () => {
    const result = await base();
    if (result.kind !== 'ready') return result;
    const bundle = buildDeleteBundle(
      [{ type: 'account', account: SAVINGS }],
      utcMillis(new Date('2026-12-14T15:00:00Z').getTime()),
      'acc-savings',
    );
    await result.database.tracker.write(
      saveKeys.preference('del-savings'),
      deleteBundleStatements(bundle),
    );
    return result;
  };
  renderApp({ path, historyKey: 'k1', start });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

describe('Custom Report with a deleted pick', () => {
  it('names a deleted Account chip and says it can be restored from Recently Deleted', async () => {
    openWithBinned(PATH);
    expect(
      await screen.findByRole('button', { name: 'Filter: Deleted account. Open filters' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The chosen account was deleted. Restore it from Recently Deleted, or remove its chip.',
      ),
    ).toBeInTheDocument();
  });

  it('says to remove the chip when the Account is gone for good', async () => {
    openSummary(PATH, SEED);
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
    expect(
      screen.getByText('The chosen account was deleted. Remove its chip to see entries.'),
    ).toBeInTheDocument();
  });

  it('uses the several forms for several deleted Accounts', async () => {
    openSummary('/reports/custom?period=rp-this-month&accounts=one,two&view=list', SEED);
    expect(
      await screen.findByText(
        'Every chosen account was deleted. Remove their chips to see entries.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the Entries again once the deleted chip is removed', async () => {
    const { user } = openSummary(PATH, SEED);
    await user.click(await screen.findByRole('button', { name: 'Remove filter: Deleted account' }));
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(screen.queryByText('No entries match.')).toBeNull();
  });

  it('says a Business pick has no Business Book left instead of an invisible dead end', async () => {
    openSummary('/reports/custom?period=rp-this-month&books=business&view=list', SEED);
    expect(
      await screen.findByText('No Business Books are left. Clear all to start again.'),
    ).toBeInTheDocument();
  });

  it('does not say that while a Business Book exists', async () => {
    const shop = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
    openSummary('/reports/custom?period=rp-this-month&books=business&view=list', [
      ...SEED,
      ...bookSeed([shop]),
    ]);
    await screen.findByText('No entries match.');
    await waitFor(() => {
      expect(screen.queryByText(/No Business Books are left/)).toBeNull();
    });
  });
});
