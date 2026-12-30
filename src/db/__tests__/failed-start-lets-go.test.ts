// @vitest-environment node
/** A tab whose start failed lets go of the data, but only once its client is closed (#737). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import type { LockPort } from '../save/ports';
import { startDatabase } from '../startup/start-database';
import { createTabOwnership } from '../tabs/tab-ownership';
import { createFakeBrowser } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

type Browser = ReturnType<typeof createFakeBrowser>;

function tab(
  browser: Browser,
  tabId: string,
  openClient: () => Promise<DbClient> = createMemoryClient,
  events: string[] = [],
) {
  const reload = vi.fn();
  const real = browser.lockPort();
  const locks: LockPort = {
    ...real,
    tryAcquire: async (name) => {
      const lock = await real.tryAcquire(name);
      if (lock === null) return null;
      return {
        ...lock,
        release: () => {
          events.push('released');
          lock.release();
        },
      };
    },
  };
  const ownership = createTabOwnership({ locks, channel: browser.channelPort(), reload, tabId });
  const start = () =>
    startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership,
      openClient,
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
  return { start, reload, ownership };
}

const isFree = async (browser: Browser) => {
  const lock = await browser.lockPort().tryAcquire('exospine-db');
  lock?.release();
  return lock !== null;
};

const refuse = () => Promise.reject(new Error('corrupt header'));

/** Answers at once, so that fake time alone decides the order. */
const EMPTY: DbClient = {
  query: () => Promise.resolve([]),
  transaction: () => Promise.resolve(),
  close: () => Promise.resolve(),
};

/** A client that fails at one step of the start, and tells when it is closed. */
function failingClient(
  step: 'query' | 'transaction',
  close: () => Promise<void> = () => Promise.resolve(),
): Promise<DbClient> {
  return Promise.resolve({ ...EMPTY, [step]: refuse, close });
}

const FAILURES: [string, () => Promise<DbClient>][] = [
  ['the open fails', refuse],
  ['the first read fails', () => failingClient('query')],
  ['a migration fails', () => failingClient('transaction')],
];

describe.each(FAILURES)('when %s', (_name, openClient) => {
  it('a tab opened afterwards starts at once', async () => {
    const browser = createFakeBrowser();
    expect(await tab(browser, 'a', openClient).start()).toMatchObject({ kind: 'storage-failure' });
    expect(await tab(browser, 'b').start()).toMatchObject({ kind: 'ready' });
  });

  it('a tab that was parked meanwhile takes over by itself, and the failed tab stays as it is', async () => {
    const browser = createFakeBrowser();
    let fail: () => void = () => undefined;
    const first = tab(browser, 'a', async () => {
      await new Promise<void>((resolve) => {
        fail = resolve;
      });
      return openClient();
    });
    const failing = first.start();
    await vi.advanceTimersByTimeAsync(0);
    const second = tab(browser, 'b');
    expect((await second.start()).kind).toBe('parked');
    fail();
    await failing;
    await vi.advanceTimersByTimeAsync(12_000);
    expect(second.reload).toHaveBeenCalledTimes(1);
    expect(first.reload).not.toHaveBeenCalled();
  });
});

describe('the order of letting go', () => {
  it('closes the client first, then frees the lock', async () => {
    const browser = createFakeBrowser();
    const events: string[] = [];
    const open = () =>
      failingClient('transaction', async () => {
        events.push('close asked');
        await new Promise((resolve) => setTimeout(resolve, 500));
        events.push('closed');
      });
    const failing = tab(browser, 'a', open, events).start();
    await vi.advanceTimersByTimeAsync(400);
    expect(await isFree(browser)).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await failing;
    expect(events).toEqual(['close asked', 'closed', 'released']);
  });

  it('frees the lock also when the close fails', async () => {
    const browser = createFakeBrowser();
    await tab(browser, 'a', () => failingClient('query', refuse)).start();
    expect(await isFree(browser)).toBe(true);
  });

  it('keeps the lock while the close has no answer', async () => {
    const browser = createFakeBrowser();
    void tab(browser, 'a', () =>
      failingClient('query', () => new Promise(() => undefined)),
    ).start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await isFree(browser)).toBe(false);
  });

  it('keeps the lock while a migration runs', async () => {
    const browser = createFakeBrowser();
    const open = () =>
      Promise.resolve({ ...EMPTY, transaction: () => new Promise<void>(() => undefined) });
    void tab(browser, 'a', open).start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await isFree(browser)).toBe(false);
  });
});

describe('what helps the person', () => {
  it('"Use here" takes the data from a failed tab after 3 seconds at most', async () => {
    const browser = createFakeBrowser();
    const failed = tab(browser, 'a', refuse);
    const second = tab(browser, 'b');
    const holding = tab(browser, 'x').ownership;
    await holding.start();
    const parked = await second.start();
    browser.crashHolder();
    await failed.start();
    if (parked.kind !== 'parked') throw new Error('expected a Parked Tab');
    const taking = parked.useHere();
    await vi.advanceTimersByTimeAsync(3000);
    await taking;
    expect(second.reload).toHaveBeenCalledTimes(1);
  });

  it('Reload in the failed tab parks it when another tab has started meanwhile', async () => {
    const browser = createFakeBrowser();
    await tab(browser, 'a', refuse).start();
    expect((await tab(browser, 'b').start()).kind).toBe('ready');
    expect((await tab(browser, 'a-again').start()).kind).toBe('parked');
  });
});

describe('"Use here" while the start is failing', () => {
  /** Tab "a" runs a migration until `fail`; its client needs `closeMs` to close. Tab "b" is parked. */
  async function failingBesideParked(closeMs: number) {
    const browser = createFakeBrowser();
    const heard: string[] = [];
    browser.channelPort().onMessage(({ tabId, type }) => heard.push(`${tabId} ${type}`));
    let fail: () => void = () => undefined;
    const transaction = () =>
      new Promise<void>((_, reject) => {
        fail = () => {
          reject(new Error('disk full'));
        };
      });
    const close = () => new Promise<void>((resolve) => setTimeout(resolve, closeMs));
    const events: string[] = [];
    const open = () => Promise.resolve({ ...EMPTY, transaction, close });
    const first = tab(browser, 'a', open, events);
    const failing = first.start();
    await vi.advanceTimersByTimeAsync(0);
    const second = tab(browser, 'b');
    const parked = await second.start();
    if (parked.kind !== 'parked') throw new Error('expected a Parked Tab');
    return { browser, heard, events, first, failing, second, useHere: parked.useHere, fail };
  }

  it('hands over once the client is closed, once, and is silent from then on', async () => {
    const t = await failingBesideParked(500);
    const taking = t.useHere();
    t.fail();
    await vi.advanceTimersByTimeAsync(400);
    expect(t.second.reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    await Promise.all([taking, t.failing]);
    expect(t.second.reload).toHaveBeenCalledTimes(1);
    t.first.ownership.letGo();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.events).toEqual(['released']);
    expect(t.heard.filter((line) => line.startsWith('a ')).at(-1)).toBe('a yielded');
    expect(t.heard.filter((line) => line === 'a yielded')).toHaveLength(1);
    expect(t.first.reload).not.toHaveBeenCalled();
  });

  it('frees nothing when the lock was taken by force before the start failed', async () => {
    const t = await failingBesideParked(0);
    const taking = t.useHere();
    await vi.advanceTimersByTimeAsync(3000);
    await taking;
    t.fail();
    await vi.advanceTimersByTimeAsync(5000);
    expect((await t.failing).kind).toBe('storage-failure');
    expect(t.events).toEqual([]);
    expect(t.heard).not.toContain('a yielded');
    expect(await isFree(t.browser)).toBe(false);
    expect(t.first.reload).toHaveBeenCalledTimes(1);
  });
});
