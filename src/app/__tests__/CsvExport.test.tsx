import { saveKeys, startDatabase, type SqlValue, type Statement } from '@/db';
import {
  accountStatement,
  categorySeed,
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  fixedOwnership,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { AccountId, CategoryId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;

const DINING = testCategory({ id: 'cat-dining' as CategoryId, name: 'Dining' });
const PAY = testCategory({ id: 'cat-pay' as CategoryId, name: 'Pay', kind: 'income' });

function seedLedger(): Statement[] {
  return [
    ...ONBOARDED,
    ...categorySeed([DINING, PAY]),
    ...entrySeed([
      testEntry({
        id: id('e1'),
        title: 'Coffee Shop',
        categoryId: DINING.id,
        amount: 550 as MinorUnits,
        occurredOn: day('2026-12-10'),
      }),
      testEntry({
        id: id('e2'),
        title: 'Paycheck',
        direction: 'inflow',
        categoryId: PAY.id,
        amount: 120000 as MinorUnits,
        occurredOn: day('2026-12-11'),
      }),
    ]),
  ];
}

function setWide(wide: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  setWide(true);
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('CSV export flows', () => {
  it('opens Data & Backup and exports full ledger CSV', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'downloadCsvFile')
      .mockImplementation(() => undefined);

    renderApp({ path: '/settings/data-backup', seed: seedLedger() });

    expect(await screen.findByRole('heading', { name: 'Data & Backup' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Import CSV' })).toHaveAttribute(
      'href',
      '/settings/data-backup/import',
    );

    await user.click(screen.getByRole('button', { name: 'Export Full Ledger CSV' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [filename, csvText] = downloadSpy.mock.calls[0] ?? [];
    expect(filename).toBe('exospine_ledger_2026-12-12.csv');
    expect(csvText).toContain('Coffee Shop');
    expect(csvText).toContain('Paycheck');
  });

  it('renders a 44px Settings gear link in the narrow TopBar', async () => {
    setWide(false);
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('link', { name: 'Settings' });

    const bar = screen.getByRole('banner');
    const settingsLink = within(bar).getByRole('link', { name: 'Settings' });
    expect(settingsLink).toHaveAttribute('href', '/settings');
    expect(settingsLink).toHaveClass('min-h-11', 'min-w-11');
  });

  it('exports filtered entries from /entries as entries_YYYY-MM-DD.csv', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'downloadCsvFile')
      .mockImplementation(() => undefined);

    renderApp({ path: '/entries', seed: seedLedger() });
    await screen.findByRole('button', { name: /Coffee Shop/ });

    await user.type(
      screen.getByRole('textbox', { name: 'Search by name, note, account, or category…' }),
      'Coffee',
    );
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Paycheck/ })).toBeNull();
    });

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [filename, csvText] = downloadSpy.mock.calls[0] ?? [];
    expect(filename).toBe('entries_2026-12-12.csv');
    expect(csvText).toContain('Coffee Shop');
    expect(csvText).not.toContain('Paycheck');
  });

  it('shows a toast and skips download when 0 entries match active filters', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'downloadCsvFile')
      .mockImplementation(() => undefined);

    renderApp({ path: '/entries', seed: seedLedger() });
    await screen.findByRole('button', { name: /Coffee Shop/ });

    await user.type(
      screen.getByRole('textbox', { name: 'Search by name, note, account, or category…' }),
      'NonexistentEntryXYZ',
    );
    await waitFor(() => {
      expect(screen.getByText('No entries match your current filters.')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    expect(await screen.findByText('No entries match the active filters.')).toBeInTheDocument();
    expect(downloadSpy).not.toHaveBeenCalled();
  });

  it('shows Exporting CSV… while /entries export is in flight', async () => {
    const user = userEvent.setup();
    vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);

    let releaseExport: (() => void) | undefined;
    let holdNextExport = false;

    const delayedStart = async () => {
      const client = await createMemoryClient();
      const origQuery = client.query.bind(client);
      const wrappedClient = {
        ...client,
        query: async <T extends Record<string, SqlValue>>(
          sql: string,
          params?: readonly SqlValue[],
        ): Promise<T[]> => {
          if (holdNextExport && sql.includes('ORDER BY e.occurred_on ASC')) {
            await new Promise<void>((resolve) => {
              releaseExport = resolve;
            });
          }
          return origQuery<T>(sql, params);
        },
      };
      const result = await startDatabase({
        checkSupport: () => Promise.resolve({ ok: true, value: true }),
        ownership: fixedOwnership(),
        openClient: () => Promise.resolve(wrappedClient),
        requestPersistence: () => Promise.resolve(),
        storage: createMemoryStorage(),
        login: createFakeLoginPort(),
        drive: openFakeDrive,
      });
      if (result.kind === 'ready') {
        await result.database.tracker.write(saveKeys.preference('seed'), seedLedger());
      }
      return result;
    };

    renderApp({ path: '/entries', start: delayedStart });
    await screen.findByRole('button', { name: /Coffee Shop/ });

    holdNextExport = true;
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    const busyBtn = await screen.findByRole('button', { name: 'Exporting CSV…' });
    expect(busyBtn).toHaveAttribute('aria-disabled', 'true');

    releaseExport?.();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
    });
  });

  it('exports filtered entries in a Custom Currency', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'downloadCsvFile')
      .mockImplementation(() => undefined);
    const xyz = 'XYZ' as CurrencyCode;

    renderApp({
      path: '/entries',
      seed: [
        ...ONBOARDED,
        {
          sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          params: ['cc-xyz', 'XYZ', 'Example Coin', 'X', 2, 1, 1],
        },
        accountStatement(
          testAccount({
            id: 'acc-xyz' as AccountId,
            name: 'Coin Wallet',
            type: 'cash',
            last4: '',
            currency: xyz,
            colour: 0,
          }),
        ),
        ...entrySeed([
          testEntry({
            id: id('e-xyz'),
            accountId: 'acc-xyz' as AccountId,
            categoryId: null,
            title: 'Custom Coin Spend',
            amount: 350 as MinorUnits,
            currency: xyz,
            occurredOn: day('2026-12-10'),
          }),
        ]),
      ],
    });

    await screen.findByRole('button', { name: /Custom Coin Spend/ });
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [, csvText] = downloadSpy.mock.calls[0] ?? [];
    expect(csvText).toContain('Custom Coin Spend');
    expect(csvText).toContain('XYZ');
  });
});
