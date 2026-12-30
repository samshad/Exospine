import type { DriveError } from './drive-port';
import type { SyncFindings } from './sync-status';
import type { RunEnd } from './sync-timer';

/** What the faults of one run add up to. Offline and signed-out are not troubles of Drive. */
export function createFaults() {
  let trouble: SyncFindings['trouble'] = null;
  let offline = false;
  let end: RunEnd = {};
  let again = false;
  return {
    note(error: DriveError | undefined): void {
      if (!error) return;
      const { fault, retryAfterMs } = error;
      if (fault === 'offline') offline = true;
      else if (fault === 'busy') {
        trouble = 'busy';
        end = { busy: retryAfterMs === undefined ? {} : { retryAfterMs } };
      } else if (fault === 'full' || fault === 'failed') trouble = fault;
    },
    failWrite(): void {
      trouble = 'failed';
    },
    missFiles(): void {
      trouble = 'missing';
    },
    passAgain(): void {
      again = true;
    },
    result: () => ({ trouble, offline, end: again ? { ...end, again } : end }),
  };
}

export type Faults = ReturnType<typeof createFaults>;
