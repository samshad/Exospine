/**
 * The handle on Sync that startup holds. The service and all it needs are loaded when the app first
 * connects, so they are not part of what a start has to load.
 */
import { SYNC_NOT_READ } from '@/domain/sync/status';
import { createEmitter } from '@/shared/lib/emitter';

import type { DrivePort } from './drive-port';
import type { SyncService, SyncServiceDeps } from './sync-service';

/** The person's answers, each only passed on. */
const ASKED = [
  'combine',
  'replace',
  'applyDeletions',
  'keepItems',
  'beforeClear',
  'startAgain',
  'dismissNotice',
  'downloadSafetyBackup',
] as const;

export function createLazySync({
  drive,
  ...deps
}: Omit<SyncServiceDeps, 'drive'> & { readonly drive: () => Promise<DrivePort> }): SyncService {
  const changed = createEmitter();
  let service: SyncService | null = null;
  let connected = false;
  let stopped = false;
  /** Nothing is asked before the service is loaded, so `stopped` is not met on a screen. */
  const asked = Object.fromEntries(
    ASKED.map((name) => [
      name,
      // Only `downloadSafetyBackup` reads the id; the others take nothing.
      (safetyId: string) =>
        service ? service[name](safetyId) : Promise.resolve({ kind: 'stopped' }),
    ]),
  ) as Pick<SyncService, (typeof ASKED)[number]>;

  return {
    connect(queryClient) {
      if (connected || stopped) return;
      connected = true;
      void Promise.all([import('./sync-service'), drive()]).then(
        ([{ createSyncService }, port]) => {
          if (stopped) return;
          service = createSyncService({ ...deps, drive: port });
          service.subscribe(changed.emit);
          service.connect(queryClient);
        },
        // The next start tries again.
        () => undefined,
      );
    },
    getStatus: () => service?.getStatus() ?? SYNC_NOT_READ,
    subscribe: changed.subscribe,
    checkNow() {
      service?.checkNow();
    },
    ...asked,
    restore: (envelope, repaired) => service?.restore(envelope, repaired) ?? Promise.resolve(null),
    eraseAll: () => service?.eraseAll() ?? Promise.resolve({ kind: 'offline' }),
    stop() {
      stopped = true;
      service?.stop();
    },
  };
}
