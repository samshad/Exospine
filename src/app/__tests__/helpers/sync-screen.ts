/**
 * The app rendered on a Device of the Sync harness, so that screens run on the real Sync and the
 * fake Drive. A second Device is just another `world.device()`.
 *
 *   const world = createWorld();                      // afterEach(() => world.end())
 *   const a = await world.device({ seed });
 *   const b = await world.device();
 *   const app = await openApp(b, DATA);               // onboarded, restarted, Sync run by the app
 *   app.calls;                                        // the Sync actions the screen asked for
 *   await app.reload();                               // unmount, restart the Device, same path
 */
import { screen, waitFor, within } from '@testing-library/react';

import type { Database } from '@/db';
import { SYNC_NOT_READ, type SyncNotice, type SyncStatus } from '@/domain/sync/status';

import type { Device } from '../../../db/__tests__/helpers/sync-devices';
import { renderApp } from './render-app';

export const DATA = '/settings/data-backup';
/** The first load of the lazy Sync parts can outlast the default second. */
export const SLOW = { timeout: 15_000 };

const ACTIONS = [
  'combine',
  'replace',
  'applyDeletions',
  'keepItems',
  'startAgain',
  'dismissNotice',
  'downloadSafetyBackup',
] as const;

export interface OpenOptions {
  /** Shown instead of the notices Sync found, for notices that cannot all stand at once. */
  notices?: readonly SyncNotice[];
  /** Run on the restarted Device before the app is drawn. */
  before?: () => void;
  /** A page already in history behind the first one, for Back to go to. */
  from?: string;
  /** The status stays unread, as before the first read, until `read()`. */
  unread?: boolean;
}

/** Notices that come while the app runs, and who on the screen is to hear of them. */
interface Later {
  notices: readonly SyncNotice[];
  readonly listeners: Set<() => void>;
  unread: boolean;
}

function watched(
  database: Database,
  calls: string[],
  options: OpenOptions,
  later: Later,
): Database {
  const real = database.sync;
  const sync = { ...real } as Record<string, unknown>;
  for (const name of ACTIONS) {
    const action = real[name] as (...args: unknown[]) => unknown;
    sync[name] = (...args: unknown[]) => {
      calls.push(name);
      return action(...args);
    };
  }
  let seen: SyncStatus | null = null;
  let added: readonly SyncNotice[] = [];
  let shown: SyncStatus | null = null;
  sync.getStatus = () => {
    if (later.unread) return SYNC_NOT_READ;
    const now = real.getStatus();
    if (now !== seen || added !== later.notices || !shown) {
      [seen, added] = [now, later.notices];
      const notices = [...(options.notices ?? now.notices), ...added];
      shown = options.notices || added.length > 0 ? { ...now, notices } : now;
    }
    return shown;
  };
  sync.subscribe = (listener: () => void) => {
    later.listeners.add(listener);
    const stop = real.subscribe(listener);
    return () => {
      later.listeners.delete(listener);
      stop();
    };
  };
  return { ...database, sync: sync as unknown as Database['sync'] };
}

async function onboarded(device: Device) {
  await device.save('preference:onboardingDone', [
    {
      sql: 'INSERT OR REPLACE INTO device_preferences (key, value) VALUES (?, ?)',
      params: ['onboardingDone', '1'],
    },
  ]);
}

export async function openApp(device: Device, path = '/', options: OpenOptions = {}) {
  const calls: string[] = [];
  const later: Later = { notices: [], listeners: new Set(), unread: options.unread === true };
  async function draw(at: string) {
    await device.restart({ connect: false });
    options.before?.();
    const database = watched(device.database, calls, options, later);
    const behind = options.from === undefined ? {} : { from: options.from };
    return renderApp({
      path: at,
      ...behind,
      start: () => Promise.resolve({ kind: 'ready', database }),
    });
  }
  await onboarded(device);
  let view = await draw(path);
  return {
    calls,
    /** The first status arrives. */
    read() {
      later.unread = false;
      for (const listener of later.listeners) listener();
    },
    /** One more notice, behind those that are there. */
    arrive(notice: SyncNotice) {
      later.notices = [...later.notices, notice];
      for (const listener of later.listeners) listener();
    },
    get router() {
      return view.router;
    },
    async reload() {
      const { pathname, search } = view.router.state.location;
      view.unmount();
      view = await draw(`${pathname}${search}`);
    },
  };
}

export type SyncApp = Awaited<ReturnType<typeof openApp>>;

/**
 * Waits until the page under the shell is on screen. The lazy Sync parts stay loaded from one app of
 * a file to the next, so a later app draws the banner before its page, and a press made in between
 * is lost (see `sync-question-press`).
 */
export const pageDrawn = () =>
  waitFor(() => {
    const main = document.querySelector('main');
    if (!main?.textContent) throw new Error('the page is not drawn yet (test)');
  }, SLOW);

/** The banner or pinned line around `found`: the nearest box that holds a button. */
export function noticeLine(found: HTMLElement) {
  let box = found;
  while (box.parentElement && within(box).queryAllByRole('button').length === 0) {
    box = box.parentElement;
  }
  return box;
}

export const syncProblemLinks = () => screen.queryAllByRole('link', { name: 'Sync problem' });

/** The value, or a failed test where there is none. */
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('nothing there (test)');
  return value;
}
