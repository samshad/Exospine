import { type Database, saveKeys, type Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { accountStatement, categorySeed, entrySeed, testAccount, testCategory } from '@/db/testing';
import {
  type AccountId,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type CategoryId,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type ReportFilter,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const acct = (id: string, name: string) =>
  testAccount({ id: id as AccountId, name, sortOrder: 20 });
const report = (filter: Partial<ReportFilter>): readonly Statement[] =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Tracked',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: { ...EMPTY_REPORT_FILTER, ...filter },
        view: DEFAULT_VIEW_SETTINGS,
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
const PATH = '/reports/custom/r1';
const chip = (name: string) =>
  screen.findByRole('button', { name: `Filter: ${name}. Open filters` });
const noChip = (name: string) => screen.queryByRole('button', { name: new RegExp(name) });

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

/** The app at `path`, with the database kept so a test can write behind it and read what was stored. */
function open(seed: readonly Statement[], path = PATH, binned?: (db: Database) => Promise<void>) {
  const base = memoryStart(seed);
  let database: Database | undefined;
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') {
      database = result.database;
      await binned?.(result.database);
    }
    return result;
  };
  const rendered = renderApp({ path, historyKey: 'k1', start });
  const stored = async () => {
    const rows = await database?.client.query<{ filter: string }>(
      "SELECT filter FROM saved_reports WHERE id = 'r1'",
    );
    return rows?.[0]?.filter ?? '';
  };
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }), stored };
}

async function previousPeriod() {
  const [button] = await screen.findAllByRole('button', { name: /^Previous period/ });
  if (button === undefined) throw new Error('No period stepper');
  return button;
}

describe('a deleted chip stays until it is removed and saved (stories 122, 123)', () => {
  const SEED = [...ONBOARDED, ...report({ accountIds: ['gone' as AccountId] })];

  it('keeps the "Deleted account" chip on a reopen, and the stored report changes on Save Changes alone', async () => {
    const { user, router, stored } = open(SEED);
    await chip('Deleted account');
    await startWritten(router);
    await user.click(await screen.findByRole('button', { name: 'Remove filter: Deleted account' }));
    await screen.findByText('Edited');
    expect(noChip('Deleted account')).toBeNull();
    // Nothing is stored yet: reopening from the hub brings the chip back.
    expect(await stored()).toContain('gone');
    await act(() => router.navigate('/reports'));
    await act(() => router.navigate(PATH));
    expect(await chip('Deleted account')).toBeVisible();
    expect(screen.queryByText('Edited')).toBeNull();
    await startWritten(router);

    await user.click(await screen.findByRole('button', { name: 'Remove filter: Deleted account' }));
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "Tracked".')).toBeVisible();
    expect(await stored()).not.toContain('gone');
    await act(() => router.navigate('/reports'));
    await act(() => router.navigate(PATH));
    await screen.findByRole('heading', { name: 'Tracked' });
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    expect(noChip('Deleted account')).toBeNull();
  });

  it('brings the name and the Entries back when the Account is restored from Recently Deleted', async () => {
    const old = acct('old', 'Old Wallet');
    const entry = dec('Lunch', '2026-12-04', { accountId: 'old' as AccountId });
    const seed = [...ONBOARDED, ...entrySeed([entry]), ...report({ accountIds: [old.id] })];
    const bin = async (database: Database) => {
      await database.tracker.write(saveKeys.preference('seed-old'), [accountStatement(old)]);
      const bundle = buildDeleteBundle(
        [
          { type: 'account', account: old },
          { type: 'entry', entry, categoryName: null },
        ],
        utcMillis(new Date('2026-12-14T15:00:00Z').getTime()),
        'g-old',
      );
      await database.tracker.write(saveKeys.preference('del-old'), deleteBundleStatements(bundle));
    };
    const { user, router } = open(seed, PATH, bin);
    expect(await chip('Deleted account')).toBeVisible();
    expect(await screen.findByText('No entries match.')).toBeVisible();

    await act(() => router.navigate('/settings/recently-deleted'));
    const row = await screen.findByRole('listitem', { name: 'Old Wallet' });
    await user.click(within(row).getByRole('button', { name: 'Restore' }));
    await screen.findByText(/restored/);
    const lunch = await screen.findByRole('listitem', { name: 'Lunch' });
    await user.click(within(lunch).getByRole('button', { name: 'Restore' }));
    await screen.findByText('Entry restored');

    await act(() => router.navigate(PATH));
    expect(await chip('Old Wallet')).toBeVisible();
    expect(await screen.findByText('Lunch')).toBeVisible();
    expect(noChip('Deleted account')).toBeNull();
  });
});

describe('deleting a record a Saved Report uses is never blocked (story 126)', () => {
  it('deletes an Account the report names, and the report keeps its row', async () => {
    const seed = [
      ...ONBOARDED,
      accountStatement(acct('travel', 'Travel')),
      ...report({ accountIds: ['travel' as AccountId] }),
    ];
    const { user, router, stored } = open(seed, '/accounts/travel');
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Account deleted')).toBeVisible();
    expect(await stored()).toContain('travel');
    await act(() => router.navigate(PATH));
    expect(await chip('Deleted account')).toBeVisible();
  });
});

describe('merges are followed by a Saved Report (stories 119, 120, B6)', () => {
  it('follows an Account merge for a report opened before it, and Save Changes keeps the target', async () => {
    const seed = [
      ...ONBOARDED,
      accountStatement(acct('travel', 'Travel')),
      ...report({ accountIds: ['travel' as AccountId, DEFAULT_ACCOUNT_ID] }),
    ];
    const { user, router, stored } = open(seed);
    expect(await chip('Travel +1')).toBeVisible();
    await act(() => router.navigate('/accounts/travel'));
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Travel" into' });
    await user.click(within(picker).getByRole('button', { name: /Cash/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Cash"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    await screen.findByText('Merged into Cash');

    await act(() => router.navigate(PATH));
    await screen.findByRole('heading', { name: 'Tracked' });
    expect(await chip('Cash')).toBeVisible();
    expect(noChip('Deleted account')).toBeNull();
    expect(noChip('Travel')).toBeNull();
    await startWritten(router);
    await user.click(await previousPeriod());
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "Tracked".')).toBeVisible();
    const filter = await stored();
    expect(filter.match(/"default"/g)).toHaveLength(1);
    expect(filter).not.toContain('travel');
  });

  it('follows a Category merge with no duplicate chip', async () => {
    const cat = (id: string, name: string, sortOrder: number) =>
      testCategory({ id: id as CategoryId, name, sortOrder });
    const seed = [
      ...ONBOARDED,
      { sql: 'DELETE FROM categories', params: [] },
      ...categorySeed([cat('x-food', 'Zed Food', 0), cat('x-pets', 'Zed Pets', 1)]),
      ...report({ categoryIds: ['x-pets' as CategoryId, 'x-food' as CategoryId] }),
    ];
    const { user, router, stored } = open(seed, '/settings/categories/x-pets');
    await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
    await screen.findByLabelText('Category name');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Merge Category…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
    await user.click(within(picker).getByRole('button', { name: /Zed Food/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    await screen.findByText('Merged into Zed Food');

    await act(() => router.navigate(PATH));
    expect(await chip('Categories: Zed Food')).toBeVisible();
    expect(noChip('Zed Pets')).toBeNull();
    const filter = await stored();
    expect(filter).not.toContain('x-pets');
    expect(filter.match(/x-food/g)).toHaveLength(1);
  });
});

describe('a Saved Report stays on the page behind an Entry editor (W1)', () => {
  it('never draws a blank page while the editor opens and closes', async () => {
    const seed = [...ONBOARDED, ...entrySeed([dec('Lunch', '2026-12-04')]), ...report({})];
    const { user } = open(seed);
    await screen.findByRole('heading', { name: 'Tracked', level: 1 });
    await screen.findByText('Lunch');
    let blankDraws = 0;
    const watch = new MutationObserver(() => {
      if (!document.body.textContent.includes('Tracked')) blankDraws += 1;
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await user.click(screen.getByText('Lunch'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await screen.findByRole('heading', { name: 'Tracked', level: 1 });
    watch.disconnect();
    expect(blankDraws).toBe(0);
  });
});
