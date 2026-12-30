import { saveKeys, startDatabase } from '@/db';
import { createMemoryClient, createMemoryStorage, entrySeed, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { CategoryId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dec, LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

describe('Monthly Ledger Description', () => {
  it('says "No category" for a row with no title and no Category', async () => {
    renderApp({
      path: '/reports?month=2026-12',
      historyKey: 'k1',
      seed: [
        ...LEDGER_SEED,
        ...entrySeed([
          dec('Bare', '2026-12-02', { title: '', categoryId: null as CategoryId | null }),
        ]),
      ],
    });
    const table = await screen.findByRole('table');
    expect(await within(table).findByText('No category')).toBeInTheDocument();
  });
});

describe('One-Account ledger with an address that names no Account', () => {
  it('shows the unavailable state and makes no Entry reads', async () => {
    const reads: string[] = [];
    const start = async () => {
      const result = await startDatabase({
        checkSupport: () => Promise.resolve({ ok: true, value: true }),
        ownership: fixedOwnership(),
        openClient: async () => {
          const client = await createMemoryClient();
          return {
            ...client,
            query: (sql, params) => {
              reads.push(sql);
              return client.query(sql, params);
            },
          };
        },
        requestPersistence: () => Promise.resolve(),
        storage: createMemoryStorage(),
        login: createFakeLoginPort(),
        drive: openFakeDrive,
      });
      if (result.kind === 'ready') {
        await result.database.tracker.write(saveKeys.preference('seed'), LEDGER_SEED);
      }
      return result;
    };
    renderApp({ path: '/reports/ledger/nobody?month=2026-12', historyKey: 'k1', start });
    expect(await screen.findByText('Ledger unavailable')).toBeInTheDocument();
    // The ledger's list, totals and count all read the posted Entries of the month.
    // Left out: the counted-balance strip's own read (#702), which every page makes.
    const entryReads = reads.filter((sql) => !sql.trimStart().startsWith('WITH counts AS'));
    expect(entryReads.filter((sql) => sql.includes("e.status = 'posted'"))).toEqual([]);
  });
});
