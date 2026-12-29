import { useSessionActions } from '@/db';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { SIGN_IN_PARAM, type SignInOutcome } from '@/shared/lib/login-contract';

const SAY: Record<SignInOutcome, (email: string | null) => void> = {
  ok: (email) =>
    toast.success(email === null ? 'Signed in with Google.' : `Signed in as ${email}.`),
  cancelled: () => toast('Google sign-in was cancelled.'),
  failed: () => toast.error("Google sign-in didn't work. Try again."),
  scopes: () =>
    toast.error(
      'Exospine needs both Google Drive permissions to sync. Sign in again and tick both.',
    ),
};

/** Own keys only: `toString` in the address is not an outcome. */
const isOutcome = (value: string): value is SignInOutcome => Object.hasOwn(SAY, value);

/**
 * Starts the session once per page load. After a return from Google it takes the reason out of the
 * address and says how the sign-in went.
 */
export function useSignInReturn(): void {
  const { start } = useSessionActions();
  const navigate = useNavigate();
  const location = useLocation();
  // The address the page opened with, not the one of a later navigation.
  const [arrival] = useState(location);

  // No cleanup: React's second run gets null from `start` and must not cancel the first message.
  useEffect(() => {
    const params = new URLSearchParams(arrival.search);
    const value = params.get(SIGN_IN_PARAM);
    if (value !== null) {
      params.delete(SIGN_IN_PARAM);
      const { pathname, hash } = arrival;
      const state: unknown = arrival.state;
      void navigate({ pathname, search: params.toString(), hash }, { replace: true, state });
    }
    void start(value !== null && isOutcome(value) ? value : null).then((result) => {
      if (result?.kind === 'signed-in') SAY.ok(result.email);
      else if (result) SAY[result.kind](null);
    });
  }, [arrival, navigate, start]);
}
