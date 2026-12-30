import { useSyncStatus } from '@/db';
import type { SyncStatus } from '@/domain/sync/status';
import { deviceTimeZone } from '@/shared/lib/device-clock';

import type { SignInView } from '../model/sign-in-view';
import { syncStatusLine } from '../model/sync-status-line';
import { useCheckSignIn, useSignIn } from './use-sign-in';

export interface SyncSection {
  readonly status: SyncStatus;
  /** Null while the section stays hidden. */
  readonly view: SignInView | null;
  /** The status line; see `syncStatusLine`. */
  readonly line: string | null;
  /** Whether the Device name field shows: not on a Device that never used Sync. */
  readonly named: boolean;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
}

/** Container hook for the Google Sync section of Data & Backup. */
export function useSyncSection(): SyncSection {
  const status = useSyncStatus();
  const { view, onSignIn, onSignOut } = useSignIn(status.tie !== null);
  useCheckSignIn();
  const signedOut =
    view?.canSignIn === true || status.notices.some(({ kind }) => kind === 'wrong-account');
  return {
    status,
    view,
    line: syncStatusLine(status, signedOut, deviceTimeZone()),
    named: status.ready && (status.tie !== null || view?.canSignIn === false),
    onSignIn,
    onSignOut,
  };
}
