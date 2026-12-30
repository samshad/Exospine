/** What the app says about Sync. */
import type { UtcMillis } from '../dates/instant';

export type SyncNotice =
  | { readonly kind: 'erased' }
  | { readonly kind: 'removed' }
  | { readonly kind: 'wrong-account'; readonly tiedEmail: string | null }
  | {
      readonly kind: 'newer-version';
      readonly found: number;
      readonly supported: number;
      readonly device: string;
    }
  | {
      readonly kind: 'currency-clash';
      readonly code: string;
      readonly devices: readonly [string, string];
    }
  | { readonly kind: 'join-choice' }
  | { readonly kind: 'brake'; readonly count: number; readonly device: string }
  | { readonly kind: 'sign-in-expired' }
  | { readonly kind: 'restored'; readonly safetyId: string | null }
  | { readonly kind: 'safety-saved'; readonly safetyId: string };

/** Why an action of the person did not come to `done`. */
export type SyncActionFault =
  /** Every file that could be read is damaged; these are their Devices. */
  | { readonly kind: 'damaged'; readonly devices: readonly string[] }
  | {
      /** `saving`: no quiet moment. `not-asked`: the question is no longer open. */
      readonly kind:
        | 'safety-failed'
        | 'missing'
        | 'newer'
        | 'saving'
        | 'offline'
        | 'busy'
        | 'failed'
        | 'stopped'
        | 'not-asked';
    };

/** What an action of the person came to. No action rejects. */
export type SyncActionResult = { readonly kind: 'done' } | SyncActionFault;

/** `waiting`: the Erase All Data has begun and goes on by itself. */
export type EraseAllResult = { readonly kind: 'done' | 'waiting' | 'signed-out' } | SyncActionFault;

/** A Safety Backup as a file for this Device: `missing` when Drive no longer has it. */
export type SafetyDownloadResult =
  { readonly kind: 'done'; readonly filename: string; readonly text: string } | SyncActionFault;

/**
 * `waiting` counts only the items a person knows of, while `up-to-date` also needs markers and
 * Recently Deleted copies to be sent: the activity `waiting` with the count 0 is possible.
 */
export interface SyncStatus {
  /** False until the first read; nothing below says anything yet. */
  readonly ready: boolean;
  readonly activity: 'off' | 'uploading' | 'up-to-date' | 'waiting' | 'offline';
  readonly waiting: number;
  readonly lastUploadAt: UtcMillis | null;
  /** `missing`: Drive holds no file with the data this Device has to take over. */
  readonly trouble: 'busy' | 'full' | 'failed' | 'missing' | null;
  /** A Restore or Erase All Data that is not done yet, also after a Reload. */
  readonly job: 'restore' | 'erase' | null;
  /** The names of the Devices whose file is damaged. */
  readonly damaged: readonly string[];
  /** The account this Device's data goes to; null when not tied. No `email`: unreadable or none. */
  readonly tie: { readonly email: string | null } | null;
  /** Already in order. */
  readonly notices: readonly SyncNotice[];
}

/** The status before the first read. */
export const SYNC_NOT_READ: SyncStatus = {
  ready: false,
  activity: 'off',
  waiting: 0,
  lastUploadAt: null,
  trouble: null,
  job: null,
  damaged: [],
  tie: null,
  notices: [],
};
