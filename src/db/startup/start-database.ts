import { type Result, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';

import type { DbClient, ReadClient } from '../client/db-client';
import { errorMessage } from '../client/error-message';
import { createWorkerClient } from '../client/worker-client';
import { listDevicePreferences } from '../repositories/device-preferences-repository';
import { repairHomeBook } from '../schema/home-book';
import { migrate } from '../schema/migrate';
import { browserKeyValueStore, type KeyValueStore } from '../save/ports';
import { createSaveTracker, type SaveTracker } from '../save/save-tracker';
import { browserLoginPort, type LoginPort } from '../session/login-port';
import { createSessionService, type SessionService } from '../session/session-service';
import { signedInAccount } from '../session/session-state';
import { compactAfterClear, retryCompact } from '../snapshot/compact-database';
import { stopWatchers } from '../snapshot/data-watch';
import type { AttachmentDrive } from '../sync/attachment-drive';
import type { DriveAccount, DrivePort, DriveToken } from '../sync/drive-port';
import { createLazySync } from '../sync/lazy-sync';
import type { SyncService } from '../sync/sync-service';
import { browserChannelPort, browserLockPort } from '../tabs/browser-ports';
import { createTabOwnership, type TabOwnership } from '../tabs/tab-ownership';
import { checkStorageSupport } from './storage-support';

export interface Database {
  /** Reads only; the writing client stays inside the Save Tracker. */
  client: ReadClient;
  /** The only way to write: every change goes through it. */
  tracker: SaveTracker;
  preferences: ReadonlyMap<string, string>;
  /** The Google sign-in. A Parked Tab has none, so only the Active Tab reaches the server. */
  session: SessionService;
  /** Drive Sync; idle until the app hands it its queries. */
  sync: SyncService;
  /** Here so that the writing client stays inside startup. Never rejects. */
  compactAfterClear: () => Promise<void>;
  /** The way to Attachment files. Made on the first call and kept; a failed load is not. */
  attachmentDrive?: () => Promise<AttachmentDrive>;
}

export type StartupResult =
  | { kind: 'ready'; database: Database }
  /** Another tab owns the data; `useHere` asks it to hand over and reloads this tab. */
  | { kind: 'parked'; useHere: () => Promise<void> }
  | { kind: 'storage-failure'; reason: string };

export interface StartupDeps {
  checkSupport(): Promise<Result<true, string>>;
  /** Taken before the database is opened. */
  ownership: TabOwnership;
  openClient(): Promise<DbClient>;
  requestPersistence(): Promise<void>;
  /** Where the Save Tracker keeps its counts (browser local storage). */
  storage: KeyValueStore;
  /** The browser side of the login server. */
  login: LoginPort;
  /** Makes the way to Drive once Sync starts; the token comes from the session. */
  drive: (token: DriveToken, account: DriveAccount) => Promise<DrivePort>;
  /** The same for Attachment files. Optional for the tests: without it every upload fails. */
  attachmentDrive?: (token: DriveToken, account: DriveAccount) => Promise<AttachmentDrive>;
}

const MIGRATE_REASONS = {
  'newer-schema': 'This data was saved by a newer version of Exospine.',
  'migration-failed': 'The database could not be brought up to date.',
} as const;

async function closeQuietly(client: DbClient): Promise<void> {
  try {
    await client.close();
  } catch {
    // The failure being reported is the earlier one.
  }
}

/** Calls `make` once and keeps what it gives; after a failure the next call tries again. */
function keptOnSuccess<T>(make: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | null = null;
  return () => {
    kept ??= make().catch((error: unknown) => {
      kept = null;
      throw error;
    });
    return kept;
  };
}

/**
 * The Save Tracker and session for this client, handing the data over cleanly when ownership moves.
 */
function connectSaves(
  client: DbClient,
  ownership: TabOwnership,
  { storage, login, drive, attachmentDrive }: StartupDeps,
): Pick<Database, 'tracker' | 'session' | 'sync' | 'compactAfterClear' | 'attachmentDrive'> {
  const tracker = createSaveTracker({ client, storage });
  const session = createSessionService({ login, storage, tracker });
  const compact = compactAfterClear.bind(null, client);
  const token: DriveToken = (options) => session.getAccessToken(options);
  const account: DriveAccount = () => signedInAccount(session.getState());
  const sync = createLazySync({
    client: { query: client.query.bind(client) },
    tracker,
    session,
    drive: () => drive(token, account),
    login,
    compact,
  });
  // Asked to hand over: finish the saves and what follows them, stop, close, then ownership lets go.
  ownership.onYieldRequested(async () => {
    sync.stop();
    stopWatchers(tracker);
    session.stop();
    await tracker.finish();
    tracker.stop();
    await client.close();
  });
  let closedOnLoss = false;
  const stopIfLost = () => {
    if (ownership.getState() !== 'lost') return;
    sync.stop();
    stopWatchers(tracker);
    session.stop();
    tracker.stop();
    // Let go of the storage now, so the tab that now owns it can open it.
    if (closedOnLoss) return;
    closedOnLoss = true;
    void closeQuietly(client);
  };
  ownership.subscribe(stopIfLost);
  stopIfLost();
  return {
    tracker,
    session,
    sync,
    compactAfterClear: compact,
    ...(attachmentDrive && {
      attachmentDrive: keptOnSuccess(() => attachmentDrive(token, account)),
    }),
  };
}

/**
 * Support check, tab ownership, open, trivial read, migrate, Home Book repair,
 * device preferences, then one persistence request. Any throw or failed Result
 * becomes `storage-failure`; there is no in-memory fallback.
 */
export async function startDatabase(deps: StartupDeps): Promise<StartupResult> {
  let client: DbClient | undefined;
  try {
    const support = await deps.checkSupport();
    if (!support.ok) return { kind: 'storage-failure', reason: support.error };

    const { ownership } = deps;
    if ((await ownership.start()) === 'parked') {
      return { kind: 'parked', useHere: () => ownership.useHere() };
    }

    client = await deps.openClient();
    await client.query('SELECT 1');

    const migrated = await migrate(client);
    if (!migrated.ok) {
      await closeQuietly(client);
      ownership.letGo();
      return {
        kind: 'storage-failure',
        reason: `${MIGRATE_REASONS[migrated.error.code]} ${migrated.error.detail}`,
      };
    }

    // A Device cleared or restored by an earlier version may have lost its Home Book.
    await repairHomeBook(client);

    const preferences = await listDevicePreferences(client);
    // Fire and forget: the browser's answer changes nothing for the user.
    deps.requestPersistence().catch(() => undefined);
    const saves = connectSaves(client, ownership, deps);
    if (preferences.has('compactPending')) void retryCompact(client);
    return {
      kind: 'ready',
      database: {
        client: { query: client.query.bind(client) },
        preferences,
        ...saves,
      },
    };
  } catch (error) {
    if (client) await closeQuietly(client);
    // Only now: another tab must not open the data while this one still holds it.
    deps.ownership.letGo();
    return { kind: 'storage-failure', reason: errorMessage(error) };
  }
}

export function browserStartupDeps(): StartupDeps {
  return {
    checkSupport: () => checkStorageSupport(),
    ownership: createTabOwnership({
      locks: browserLockPort(),
      channel: browserChannelPort(),
      reload: () => {
        window.location.reload();
      },
    }),
    openClient: () => Promise.resolve(createWorkerClient()),
    requestPersistence: async () => {
      await navigator.storage.persist();
    },
    storage: browserKeyValueStore(),
    login: browserLoginPort(),
    drive: async (token, account) => {
      const { createDriveClient } = await import('../sync/drive-client');
      return createDriveClient({
        fetch: (url, init) => window.fetch(url, init),
        token,
        account,
        now: () => utcMillis(deviceNow()),
      });
    },
    attachmentDrive: async (token, account) => {
      const { createAttachmentDrive } = await import('../sync/attachment-drive');
      return createAttachmentDrive({
        fetch: (url, init) => window.fetch(url, init),
        token,
        account,
        now: () => utcMillis(deviceNow()),
      });
    },
  };
}
