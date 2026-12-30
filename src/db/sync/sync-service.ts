/**
 * Sync as the app holds it: it listens for saves, sign-ins and the times of `sync-timer.ts`, and
 * makes one run at a time. Its own writes go through the Save Tracker too, so a person's save is
 * told apart by `seq`, which only the triggers on the synced tables raise.
 */
import type { QueryClient } from '@tanstack/react-query';

import type { SyncStatus } from '@/domain/sync/status';

import type { ReadClient } from '../client/db-client';
import { readSeq } from '../repositories/sync-state-repository';
import type { SaveTracker } from '../save/save-tracker';
import type { LoginPort } from '../session/login-port';
import type { SessionService } from '../session/session-state';
import type { DrivePort } from './drive-port';
import { syncPass } from './sync-pass';
import { createSyncRun } from './sync-run';
import { createSyncStatus, newFindings } from './sync-status';
import { createSyncTimer, type RunEnd } from './sync-timer';

export interface SyncService {
  /** Sync starts with the first call, which hands it the app's queries; later ones do nothing. */
  readonly connect: (queryClient: QueryClient) => void;
  readonly getStatus: () => SyncStatus;
  readonly subscribe: (listener: () => void) => () => void;
  readonly checkNow: () => void;
  /** For good: no write and no request starts afterwards, and late answers are dropped. */
  readonly stop: () => void;
}

export interface SyncServiceDeps {
  readonly client: ReadClient;
  readonly tracker: SaveTracker;
  readonly session: SessionService;
  readonly drive: DrivePort;
  readonly login: Pick<LoginPort, 'isOnline' | 'onOnline'>;
}

export function createSyncService(deps: SyncServiceDeps): SyncService {
  const { client, tracker, session, drive, login } = deps;
  let stopped = false;
  const isStopped = () => stopped;
  let queries: QueryClient | null = null;
  /** The `seq` a run has looked at; a later one is a person's save. */
  let seen = 0;
  const undo: (() => void)[] = [];
  const findings = newFindings();
  const status = createSyncStatus({
    client,
    session: session.getState,
    isOnline: () => login.isOnline(),
    findings,
    stopped: isStopped,
  });

  /** `undefined` when signed out, which differs from every account id and from none. */
  function accountNow(): string | null | undefined {
    const state = session.getState();
    return state.kind === 'local-only' ? undefined : state.accountId;
  }

  async function run(): Promise<RunEnd> {
    if (stopped || !queries) return {};
    try {
      // After a failed token refresh only this asks again while the browser stays online.
      if (session.getState().kind === 'offline') await session.check();
      if (isStopped()) return {};
      seen = await readSeq(client);
    } catch {
      return {};
    }
    // The login server may answer a token renewal with another account than the tie was checked for.
    const account = accountNow();
    const syncRun = createSyncRun({
      client,
      tracker,
      queryClient: queries,
      drive,
      stopped: () => stopped || accountNow() !== account,
      damagedFiles: findings.damagedFiles,
      keptSafety: findings.keptSafety,
    });
    return syncPass({ run: syncRun, findings, session: session.getState, changed: status.refresh });
  }

  const timer = createSyncTimer({ run, onOnline: (listener) => login.onOnline(listener) });

  /** After the Save Tracker settled: was it a change that Sync has to send? */
  async function saved(): Promise<void> {
    const { status: saving, unsavedCount } = tracker.getState();
    if (stopped || saving !== 'idle' || unsavedCount > 0) return;
    try {
      const seq = await readSeq(client);
      if (!isStopped() && seq !== seen) {
        seen = seq;
        timer.wish();
      }
    } catch {
      return;
    }
    await status.refresh();
  }

  return {
    connect(queryClient) {
      if (stopped || queries) return;
      queries = queryClient;
      undo.push(
        tracker.subscribe(() => void saved()),
        session.subscribe(() => {
          void status.refresh();
          timer.wish();
        }),
      );
      void status.refresh();
      timer.start();
    },
    getStatus: status.get,
    subscribe: status.subscribe,
    checkNow: timer.wish,
    stop() {
      stopped = true;
      timer.stop();
      for (const end of undo.splice(0)) end();
    },
  };
}
