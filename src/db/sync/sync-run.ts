/**
 * What the steps of one Sync run work with. After `stopped` says yes, no request and no write
 * starts and an answer that arrives is dropped, so the steps need no look of their own at it.
 */
import type { QueryClient } from '@tanstack/react-query';

import { err } from '@/domain/result';

import type { ReadClient, Statement } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { savesHang } from '../save/saves-hang';
import type { Database } from '../startup/start-database';
import type { DrivePort, DriveResult } from './drive-port';
import type { NewerFile } from './place-files';
import type { KeptSafetyHolder } from './safety-backup';

export interface SyncRun {
  readonly client: ReadClient;
  readonly tracker: Database['tracker'];
  readonly queryClient: QueryClient;
  /** Guarded: once stopped, every call answers `failed`. */
  readonly drive: DrivePort;
  readonly stopped: () => boolean;
  /** Damaged files by id and revision, with the Device name, kept for this start. */
  readonly damagedFiles: Map<string, string>;
  /** Files from a newer version by id and revision, kept for this start. */
  readonly newerFiles: Map<string, NewerFile>;
  readonly keptSafety: KeptSafetyHolder;
  /** True once a `write` gave up behind a save that gets no answer. */
  readonly hung: () => boolean;
  /** Notes about Sync's own files. False: not written. */
  readonly write: (statements: readonly Statement[]) => Promise<boolean>;
}

export type SyncRunParts = Omit<SyncRun, 'write' | 'hung'>;

/** What an action answers when `write` said no. */
export const notWritten = (run: Pick<SyncRun, 'hung'>) =>
  ({ kind: run.hung() ? 'saving' : 'failed' }) as const;

function guarded(drive: DrivePort, stopped: () => boolean): DrivePort {
  async function ask<T>(request: () => Promise<DriveResult<T>>): Promise<DriveResult<T>> {
    if (stopped()) return err({ fault: 'failed' });
    const answer = await request();
    return stopped() ? err({ fault: 'failed' }) : answer;
  }
  return {
    list: () => ask(() => drive.list()),
    download: (id) => ask(() => drive.download(id)),
    create: (name, properties, text) => ask(() => drive.create(name, properties, text)),
    update: (id, properties, text) => ask(() => drive.update(id, properties, text)),
    remove: (id) => ask(() => drive.remove(id)),
  };
}

export function createSyncRun({ drive, ...parts }: SyncRunParts): SyncRun {
  let hung = false;
  return {
    ...parts,
    drive: guarded(drive, parts.stopped),
    hung: () => hung,
    async write(statements) {
      if (parts.stopped()) return false;
      try {
        // Behind a hanging save it would be stored late, after its action gave up.
        if (await savesHang(parts.tracker)) {
          hung = true;
          return false;
        }
        if (parts.stopped()) return false;
        await saveThroughTracker(parts.tracker, saveKeys.syncState, statements);
        return true;
      } catch {
        return false;
      }
    },
  };
}
