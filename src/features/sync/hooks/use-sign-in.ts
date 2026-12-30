import { useSession, useSessionActions } from '@/db';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { SIGN_IN_OFFERED } from '@/shared/lib/sign-in-offered';
import { useEffect } from 'react';
import { toast } from 'sonner';

import { type SignInView, signInView, STILL_SAVING_TEXT } from '../model/sign-in-view';

export interface SignInControls {
  readonly view: SignInView | null;
  readonly onSignIn: () => void;
  /** As `onSignIn`, for a button that stays disabled until it has answered. */
  readonly signInAndWait: () => Promise<void>;
  readonly onSignOut: () => void;
}

/** Container hook for the sign-in controls in Settings. */
export function useSignIn(): SignInControls {
  const session = useSession();
  const { signIn, signOut } = useSessionActions();
  const signInOnce = useWriteOnce();
  const email = session.kind === 'local-only' ? null : session.email;
  // Free again after `leaving` too: Back from Google can bring this same page back.
  const signInAndWait = async () => {
    await signInOnce(async () => {
      if ((await signIn()) === 'saving') toast(STILL_SAVING_TEXT);
    });
  };
  return {
    view: signInView(session.kind, email, SIGN_IN_OFFERED),
    onSignIn: () => {
      void signInAndWait();
    },
    signInAndWait,
    onSignOut: () => {
      void signOut();
    },
  };
}

/** Asks the server again when the page opens. */
export function useCheckSignIn(): void {
  const { check } = useSessionActions();
  useEffect(() => {
    void check();
  }, [check]);
}
