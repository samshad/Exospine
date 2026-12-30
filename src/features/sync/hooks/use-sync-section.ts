import { useSyncStatus } from '@/db';
import type { SyncStatus } from '@/domain/sync/status';
import { deviceTimeZone } from '@/shared/lib/device-clock';
import { useEffect, useState } from 'react';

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

/** How long the status may take before the line says that it cannot be read. */
const UNREAD_AFTER_MS = 10_000;

/** True once the status was still not read after a while on the page. */
function useUnread(ready: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => {
      setLate(true);
    }, UNREAD_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [ready]);
  return late && !ready;
}

/** Container hook for the Google Sync section of Data & Backup. */
export function useSyncSection(): SyncSection {
  const status = useSyncStatus();
  const { view, onSignIn, onSignOut } = useSignIn(status.tie !== null);
  useCheckSignIn();
  const unread = useUnread(status.ready);
  const signedOut =
    view?.canSignIn === true || status.notices.some(({ kind }) => kind === 'wrong-account');
  return {
    status,
    view,
    line: syncStatusLine(status, { signedOut, unread, timeZone: deviceTimeZone() }),
    named: status.ready && (status.tie !== null || view?.canSignIn === false),
    onSignIn,
    onSignOut,
  };
}
