import { createTabOwnership, saveKeys, startDatabase, type StartupResult } from '@/db';
import {
  createFakeBrowser,
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stateOf, sub } from './helpers/auto-pay-rows';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

/** The local storage of the one browser; each tab has its own view of it. */
let local = createMemoryStorage();

// 2026-12-12 11:00 in Halifax.
beforeEach(() => {
  local = createMemoryStorage();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** One browser tab: its own database client, sharing the browser's locks, messages and storage. */
function tab(browser: ReturnType<typeof createFakeBrowser>, tabId: string) {
  const storage = local.otherTab();
  const start = (): Promise<StartupResult> =>
    startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: createTabOwnership({
        locks: browser.lockPort(),
        channel: browser.channelPort(),
        reload: vi.fn(),
        tabId,
      }),
      openClient: createMemoryClient,
      requestPersistence: () => Promise.resolve(),
      storage,
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
  return start;
}

type Ready = Extract<StartupResult, { kind: 'ready' }>;

/** The tab that owns the database, with one Subscription already due. */
async function seededOwner(browser: ReturnType<typeof createFakeBrowser>): Promise<Ready> {
  const owner = await tab(browser, 'a')();
  if (owner.kind !== 'ready') throw new Error('expected the first tab to own the database');
  await owner.database.tracker.write(saveKeys.preference('seed'), [
    ...ONBOARDED,
    ...entrySeed([sub('rent', '2026-12-05')]),
  ]);
  return owner;
}

const rowsOf = (owner: Ready) =>
  owner.database.client.query<{ status: string; due_on: string }>(
    'SELECT status, due_on FROM entries',
  );

describe('auto-pay in two tabs (story 111)', () => {
  it('runs only in the tab that owns the database: a parked tab pays nothing', async () => {
    const browser = createFakeBrowser();
    const owner = await seededOwner(browser);

    renderApp({ start: tab(browser, 'b') });
    expect(
      await screen.findByRole('heading', { name: 'Exospine is open in another tab' }),
    ).toBeInTheDocument();
    // Only the parked page: no shell, so no runner is mounted in this tab.
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(screen.queryByText(/scheduled entr/)).toBeNull();
    expect(stateOf(await rowsOf(owner))).toEqual(['scheduled 2026-12-05']);
  });

  it('pays once in the owning tab', async () => {
    const browser = createFakeBrowser();
    const owner = await seededOwner(browser);
    renderApp({ start: () => Promise.resolve(owner) });
    expect(await screen.findByText('Paid 1 scheduled entry automatically.')).toBeInTheDocument();
    expect(stateOf(await rowsOf(owner))).toEqual(['posted 2026-12-05', 'scheduled 2027-01-05']);
  });
});
