/**
 * The handle on Sync that startup holds. The service and all it needs are loaded when the app first
 * connects, so they are not part of what a start has to load.
 */
import { SYNC_NOT_READ, type SyncActionResult } from '@/domain/sync/status';
import { createEmitter } from '@/shared/lib/emitter';

import type { DrivePort } from './drive-port';
import type { SyncService, SyncServiceDeps } from './sync-service';

export function createLazySync({
  drive,
  ...deps
}: Omit<SyncServiceDeps, 'drive'> & { readonly drive: () => Promise<DrivePort> }): SyncService {
  const changed = createEmitter();
  let service: SyncService | null = null;
  let connected = false;
  let stopped = false;
  /** Nothing is asked before the service is loaded, so `stopped` is not met on a screen. */
  const ask = (name: 'combine' | 'replace') => (): Promise<SyncActionResult> =>
    service ? service[name]() : Promise.resolve({ kind: 'stopped' });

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
    combine: ask('combine'),
    replace: ask('replace'),
    stop() {
      stopped = true;
      service?.stop();
    },
  };
}
