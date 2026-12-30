import { useEraseAllData, useSession, useSyncStatus } from '@/db';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { deviceTimeZone } from '@/shared/lib/device-clock';
import { guardSecondPress } from '@/shared/lib/second-press';
import { SIGN_IN_OFFERED } from '@/shared/lib/sign-in-offered';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { eraseBlockedText, eraseFaultText } from '../model/erase-all-texts';
import { syncStatusLine } from '../model/sync-status-line';

export interface EraseAllState {
  /** Whether the Danger zone has the row at all. */
  readonly shown: boolean;
  readonly open: boolean;
  readonly isErasing: boolean;
  /** Asked at each press of Back, as `isErasing` comes a moment after the press. */
  readonly isEraseRunning: () => boolean;
  /** Set once the Erase has begun and is not done: it goes on by itself. */
  readonly unfinished: string | null;
  /** Why the button is off, apart from the typed word. */
  readonly blocked: string | null;
  /** What the last press answered. */
  readonly fault: string | null;
  readonly typed: string;
  readonly onType: (typed: string) => void;
  readonly onOpen: () => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}

/** Container hook for the Erase All Data row and its box. */
export function useEraseAll(onResetBookScope: () => void): EraseAllState {
  const status = useSyncStatus();
  const session = useSession();
  const navigate = useNavigate();
  const erase = useEraseAllData({
    onResetBookScope: () => {
      // As after Clear This Device: the welcome page comes, and Back does not lead here again.
      guardSecondPress();
      onResetBookScope();
      void navigate('/', { replace: true });
    },
  });
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [fault, setFault] = useState<string | null>(null);
  const [begun, setBegun] = useState(false);
  const eraseOnce = useWriteOnce();
  const running = useRef(false);

  const otherAccount = status.notices.some(({ kind }) => kind === 'wrong-account');
  const signedOut = session.kind === 'local-only' || session.kind === 'expired' || otherAccount;
  const unfinished =
    !erase.isPending && (begun || status.job === 'erase')
      ? syncStatusLine(
          { ...status, job: 'erase' },
          { signedOut, unread: false, timeZone: deviceTimeZone() },
        )
      : null;

  const reset = (next: boolean) => {
    setOpen(next);
    setTyped('');
    setFault(null);
    setBegun(false);
  };

  const onConfirm = () => {
    if (erase.isPending || typed !== 'ERASE') return;
    void eraseOnce(() => {
      running.current = true;
      setFault(null);
      return erase.mutateAsync().finally(() => {
        running.current = false;
      });
    })?.then(
      ({ kind }) => {
        if (kind === 'done') reset(false);
        else if (kind === 'waiting') setBegun(true);
        else setFault(eraseFaultText(kind));
      },
      () => {
        setFault(eraseFaultText('failed'));
      },
    );
  };

  return {
    shown: status.ready && (SIGN_IN_OFFERED || status.tie !== null),
    open,
    isErasing: erase.isPending,
    isEraseRunning: () => running.current,
    unfinished,
    blocked: eraseBlockedText(session.kind, otherAccount, status.tie?.email ?? null),
    fault,
    typed,
    onType: setTyped,
    onOpen: () => {
      reset(true);
    },
    onOpenChange: (next) => {
      if (!erase.isPending) reset(next);
    },
    onConfirm,
  };
}
