/**
 * Sync as the app holds it: it listens for saves, sign-ins and the times of `sync-timer.ts`, and
 * makes one run at a time. Its own writes go through the Save Tracker too, so a person's save is
 * told apart by `seq`, which only the triggers on the synced tables raise.
 */
import type { QueryClient } from '@tanstack/react-query';

import type { BackupEnvelope, Result } from '@/domain';
import type { StoredTie } from '@/domain/sync/account-tie';
import type {
  EraseAllResult,
  SafetyDownloadResult,
  SyncActionFault,
  SyncActionResult,
  SyncStatus,
} from '@/domain/sync/status';

import type { ReadClient } from '../client/db-client';
import { readSeq } from '../repositories/sync-state-repository';
import type { SaveTracker } from '../save/save-tracker';
import type { LoginPort } from '../session/login-port';
import type { SessionService } from '../session/session-state';
import { endCleared } from '../snapshot/end-clear';
import type { RestoreBackupError, RestoreBackupResult } from '../snapshot/restore-snapshot';
import type { ActionParts } from './action-parts';
import { applyBrake, keepDeleted } from './brake-answers';
import { keepClearCopy } from './clear-copy';
import type { DrivePort } from './drive-port';
import { eraseAll } from './erase';
import { combine, replaceWithDrive } from './join';
import { dismissStoredNotice } from './notice-dismiss';
import { createOfflineAsks } from './offline-asks';
import { restoreAll, type RestoreAllResult, restoreAnswer } from './restore-all';
import { readSafetyDownload } from './safety-download';
import { createSaveWaits } from './save-waits';
import { startAgain } from './start-again';
import { accountOf, syncPass } from './sync-pass';
import { createSyncRun, type SyncRun } from './sync-run';
import { createSyncSlot } from './sync-slot';
import { createSyncStatus, newFindings } from './sync-status';
import { createSyncTimer, type RunEnd } from './sync-timer';

export interface SyncService {
  /** Sync starts with the first call, which hands it the app's queries; later ones do nothing. */
  readonly connect: (queryClient: QueryClient) => void;
  readonly getStatus: () => SyncStatus;
  readonly subscribe: (listener: () => void) => () => void;
  readonly checkNow: () => void;
  /** The Restore of a tied Device, with the checked file. Null: not asked at all. */
  readonly restore: (
    envelope: BackupEnvelope,
    repairedCount: number,
  ) => Promise<Result<RestoreBackupResult, RestoreBackupError> | null>;
  /** Erase All Data: `waiting` has begun and goes on by itself, also after a Reload. */
  readonly eraseAll: () => Promise<EraseAllResult>;
  /** The person's answers. None is a TanStack mutation, and none rejects. */
  readonly combine: () => Promise<SyncActionResult>;
  readonly replace: () => Promise<SyncActionResult>;
  /** The brake: remove here what another Device removed, or keep it everywhere. */
  readonly applyDeletions: () => Promise<SyncActionResult>;
  readonly keepItems: () => Promise<SyncActionResult>;
  /** Closes a `restored` or `safety-saved` notice. */
  readonly dismissNotice: () => Promise<SyncActionResult>;
  readonly downloadSafetyBackup: (safetyId: string) => Promise<SafetyDownloadResult>;
  /** Clear This Device's Safety Backup: anything but `done` means there is none. */
  readonly beforeClear: () => Promise<SyncActionResult>;
  /** After an erase or a removal: this Device's data goes to Drive again. */
  readonly startAgain: () => Promise<SyncActionResult>;
  /** For good: no write and no request starts afterwards, and late answers are dropped. */
  readonly stop: () => void;
}

export interface SyncServiceDeps {
  readonly client: ReadClient;
  readonly tracker: SaveTracker;
  readonly session: SessionService;
  readonly drive: DrivePort;
  readonly login: Pick<LoginPort, 'isOnline' | 'onOnline'>;
  /** Rewrites the database file after a clear. */
  readonly compact: () => Promise<void>;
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
  const asks = createOfflineAsks(session);
  const slot = createSyncSlot();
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

  /** For one run or action; it stops when the account it began with is gone. */
  function newRun(queryClient: QueryClient): SyncRun {
    // The login server may answer a token renewal with another account than the tie was checked for.
    const account = accountNow();
    return createSyncRun({
      client,
      tracker,
      queryClient,
      drive,
      stopped: () => stopped || accountNow() !== account,
      damagedFiles: findings.damagedFiles,
      newerFiles: findings.newerFiles,
      keptSafety: findings.keptSafety,
    });
  }

  /** The end of an Erase All Data; no screen may be open for it. */
  function cleared(): void {
    if (queries) void endCleared({ session, compact: deps.compact, queryClient: queries });
  }

  async function run(): Promise<RunEnd> {
    if (stopped || !queries) return {};
    try {
      // After a failed token refresh only this asks again while the browser stays online.
      await asks.forRun();
      if (isStopped()) return {};
      seen = await readSeq(client);
    } catch {
      return {};
    }
    const syncRun = newRun(queries);
    const parts = { run: syncRun, findings, session: session.getState };
    return syncPass({ ...parts, changed: status.refresh, cleared });
  }

  /** `work` for a signed-in person; never rejects. */
  async function guardedly<T extends { readonly kind: string }>(
    work: (parts: ActionParts) => Promise<T>,
  ): Promise<T | SyncActionFault> {
    if (stopped || !queries) return { kind: 'stopped' };
    try {
      await asks.now();
      if (session.getState().kind === 'offline') return { kind: 'offline' };
      const syncRun = newRun(queries);
      const account = (tie: StoredTie = null) =>
        syncRun.stopped() ? null : accountOf(session.getState(), tie);
      const answer = await work({ run: syncRun, findings, account });
      // `waiting` has begun, so it is never told as `stopped`.
      const begun = answer.kind === 'done' || answer.kind === 'waiting';
      return !begun && syncRun.stopped() ? { kind: 'stopped' } : answer;
    } catch {
      // Storage that does not answer, or a closed database.
      return { kind: 'failed' };
    }
  }

  async function perform<T extends { readonly kind: string }>(
    work: (parts: ActionParts) => Promise<T>,
  ): Promise<T | SyncActionFault> {
    const answer = await guardedly(work);
    // It uploads after a write, and looks again after a question that no longer holds.
    if (['done', 'not-asked', 'missing', 'damaged'].includes(answer.kind)) timer.wish();
    // Only what wrote is worth the wait: the reads may hang behind a save, and hold the slot.
    if (answer.kind === 'done' || answer.kind === 'waiting') await status.refresh();
    else void status.refresh();
    return answer;
  }

  const { whenHanging, whenNotQuiet } = createSaveWaits(tracker, () => (stopped ? null : queries));
  const act = (name: string, work: (parts: ActionParts) => Promise<SyncActionResult>) =>
    slot.act(name, () => perform(work), whenNotQuiet);

  const timer = createSyncTimer({
    run: () => slot.inTurn(run),
    onOnline: (listener) =>
      login.onOnline(() => {
        asks.online();
        listener();
      }),
  });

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
          // Before the run that follows: it must not ask for what was just answered.
          asks.seen();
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
    // Named by the file: another file is another action. The next run goes on with its job.
    async restore(envelope, repairedCount) {
      const outcome = await slot.act<RestoreAllResult>(
        `restore ${envelope.checksum}`,
        () =>
          perform(async (parts) => {
            const answer = await restoreAll(parts, envelope.data);
            // A token that could not be renewed turns the session `offline` only on the way.
            const offline = session.getState().kind === 'offline';
            return answer.kind === 'safety-failed' && offline ? { kind: 'offline' } : answer;
          }),
        async () => (await whenHanging('hanging')) ?? whenNotQuiet(),
      );
      return restoreAnswer(outcome, tracker, envelope, repairedCount);
    },
    // No copy, so a refused save does not stop it; only one that hangs does.
    eraseAll: () =>
      slot.act<EraseAllResult>(
        'erase',
        () => perform((parts) => eraseAll(parts, cleared)),
        () => whenHanging('saving'),
      ),
    combine: () => act('combine', combine),
    replace: () => act('replace', replaceWithDrive),
    applyDeletions: () => act('apply', applyBrake),
    keepItems: () => act('keep', keepDeleted),
    startAgain: () => act('start', startAgain),
    // Not `perform`: no run is to follow, the Device is about to be cleared.
    beforeClear: () => slot.act('clear', () => guardedly(keepClearCopy)),
    // No session and no slot: it is a note of this Device alone.
    async dismissNotice() {
      if (stopped) return { kind: 'stopped' };
      const answer = await dismissStoredNotice(client, tracker);
      await status.refresh();
      return answer;
    },
    // No slot: it changes nothing.
    downloadSafetyBackup: (safetyId) => guardedly((parts) => readSafetyDownload(parts, safetyId)),
    stop() {
      stopped = true;
      timer.stop();
      for (const end of undo.splice(0)) end();
    },
  };
}
