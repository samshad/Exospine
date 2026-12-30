/**
 * What runs have found, kept in memory for this start, and the status made of it and of what is
 * stored. The questions are never stored: the first run after a start finds them again.
 */
import { utcMillis } from '@/domain/dates/instant';
import { type StoredTie, tieStanding } from '@/domain/sync/account-tie';
import { orderNotices, readStoredNotice } from '@/domain/sync/notices';
import { SYNC_NOT_READ, type SyncNotice, type SyncStatus } from '@/domain/sync/status';
import { createEmitter } from '@/shared/lib/emitter';

import type { ReadClient } from '../client/db-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import { countWaiting, getSyncState, hasUnsent } from '../repositories/sync-state-repository';
import type { SessionState } from '../session/session-state';
import type { AskedNote } from './asked-note';
import type { NewerFile } from './place-files';
import type { KeptSafetyHolder } from './safety-backup';
import { readSyncJob } from './sync-job';

export type SyncQuestion = Extract<
  SyncNotice,
  { kind: 'newer-version' | 'currency-clash' | 'join-choice' | 'brake' }
>;

export interface SyncFindings {
  question: SyncQuestion | null;
  /** Read from Drive again by each run. */
  gone: 'erased' | 'removed' | null;
  trouble: SyncStatus['trouble'];
  /** Another Device restored a Backup, and its data is not here yet. */
  behind: boolean;
  damaged: readonly string[];
  offline: boolean;
  uploading: boolean;
  /** What a join was stopped at, as `joinKey` tells it: while that holds, its question stays. */
  joinStop: string | null;
  /** As `asked-note.ts` stores it. */
  asked: AskedNote | null;
  /** The Device these were found for; a Clear takes it away. */
  deviceId: string | null;
  /** Damaged files by id and revision, with the Device name: not downloaded again. */
  readonly damagedFiles: Map<string, string>;
  /** Files from a newer version by id and revision: not downloaded again. */
  readonly newerFiles: Map<string, NewerFile>;
  readonly keptSafety: KeptSafetyHolder;
}

export const newFindings = (): SyncFindings => ({
  question: null,
  gone: null,
  trouble: null,
  damaged: [],
  offline: false,
  uploading: false,
  deviceId: null,
  damagedFiles: new Map(),
  newerFiles: new Map(),
  behind: false,
  joinStop: null,
  asked: null,
  keptSafety: { value: null },
});

interface Stored {
  readonly tie: StoredTie;
  readonly waiting: number;
  /** Markers and Recently Deleted copies too, which `waiting` does not count. */
  readonly unsent: boolean;
  readonly lastUploadAt: string | null;
  readonly uploaded: boolean;
  readonly notice: SyncNotice | null;
  readonly jobOpen: boolean;
  /** Null also for a job that cannot be read. */
  readonly job: SyncStatus['job'];
}

async function readStored(client: ReadClient): Promise<Stored> {
  const { tie } = await readSyncDevice(client);
  const job = await getSyncState(client, 'job');
  return {
    jobOpen: job !== null,
    job: job === null ? null : (readSyncJob(job)?.kind ?? null),
    tie,
    waiting: await countWaiting(client),
    unsent: await hasUnsent(client),
    lastUploadAt: await getSyncState(client, 'lastUploadAt'),
    uploaded: (await getSyncState(client, 'ownRevision')) !== null,
    notice: readStoredNotice(await getSyncState(client, 'notice')),
  };
}

/** An email that was never known is stored as ''. */
function tieOf(tie: StoredTie): SyncStatus['tie'] {
  if (tie === null) return null;
  return { email: tie === 'unreadable' ? null : tie.email || null };
}

function activityOf(
  session: SessionState,
  stored: Stored,
  found: SyncFindings,
  online: boolean,
): SyncStatus['activity'] {
  if (session.kind === 'local-only' || session.kind === 'checking') return 'off';
  if (tieStanding(session, stored.tie) === 'other') return 'off';
  if (session.kind === 'expired') return stored.tie === null ? 'off' : 'waiting';
  if (session.kind === 'offline' || found.offline || !online) return 'offline';
  if (found.uploading) return 'uploading';
  const behind = stored.unsent || !stored.uploaded || stored.jobOpen;
  const held = found.question !== null || found.gone !== null || found.trouble !== null;
  return behind || held || found.behind ? 'waiting' : 'up-to-date';
}

function noticesOf(session: SessionState, stored: Stored, found: SyncFindings): SyncNotice[] {
  const notices: SyncNotice[] = stored.notice ? [stored.notice] : [];
  if (session.kind === 'local-only') return notices;
  if (tieStanding(session, stored.tie) === 'other') {
    const { tie } = stored;
    const tiedEmail = tie === null || tie === 'unreadable' ? null : tie.email;
    return orderNotices([...notices, { kind: 'wrong-account', tiedEmail }]);
  }
  if (found.gone && stored.tie !== null) notices.push({ kind: found.gone });
  if (found.question) notices.push(found.question);
  if (session.kind === 'expired' && stored.tie !== null) notices.push({ kind: 'sign-in-expired' });
  return orderNotices(notices);
}

export function createSyncStatus(deps: {
  client: ReadClient;
  session: () => SessionState;
  isOnline: () => boolean;
  findings: SyncFindings;
  stopped: () => boolean;
}) {
  const changed = createEmitter();
  let status = SYNC_NOT_READ;
  let asked = 0;

  return {
    get: (): SyncStatus => status,
    subscribe: changed.subscribe,
    /** Reads again; an older read that answers late is dropped. Never rejects. */
    refresh: async (): Promise<void> => {
      if (deps.stopped()) return;
      asked += 1;
      const mine = asked;
      let stored: Stored;
      try {
        stored = await readStored(deps.client);
      } catch {
        return;
      }
      if (deps.stopped() || mine !== asked) return;
      const session = deps.session();
      const found = deps.findings;
      const at = stored.lastUploadAt;
      const next: SyncStatus = {
        ready: true,
        activity: activityOf(session, stored, found, deps.isOnline()),
        waiting: stored.waiting,
        lastUploadAt: at === null ? null : utcMillis(Number(at)),
        trouble: found.trouble,
        job: stored.job,
        damaged: found.damaged,
        tie: tieOf(stored.tie),
        notices: noticesOf(session, stored, found),
      };
      if (JSON.stringify(next) === JSON.stringify(status)) return;
      status = next;
      changed.emit();
    },
  };
}
