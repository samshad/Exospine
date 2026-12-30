export type SignInStatus = 'checking' | 'signed-in' | 'offline' | 'expired' | 'local-only';

export const GOOGLE_SYNC_TEXT = 'Google Sync';
export const SIGN_IN_TEXT = 'Sign in with Google';
export const MANAGE_SYNC_TEXT = 'Manage Google Sync';
export const STILL_SAVING_TEXT = 'Exospine is still saving. Try again in a moment.';

export const EXPIRED_TEXT = 'Sign-in expired';

const STATE_TEXT: Record<SignInStatus, string> = {
  checking: 'Checking your sign-in…',
  'signed-in': 'Signed in',
  offline: 'Signed in, but offline',
  expired: EXPIRED_TEXT,
  'local-only': 'Local only',
};

export interface SignInBadge {
  readonly text: string;
  readonly variant: 'secondary' | 'outline';
}

/** No badge means the card keeps its own. */
const BADGES: Partial<Record<SignInStatus, SignInBadge>> = {
  'signed-in': { text: STATE_TEXT['signed-in'], variant: 'secondary' },
  offline: { text: 'Google Drive Offline', variant: 'outline' },
  expired: { text: STATE_TEXT.expired, variant: 'outline' },
};

export interface SignInView {
  readonly status: SignInStatus;
  readonly email: string | null;
  readonly stateText: string;
  readonly badge: SignInBadge | null;
  readonly canSignIn: boolean;
  readonly canSignOut: boolean;
}

/** What the sign-in controls show; null while they stay hidden. */
export function signInView(
  status: SignInStatus,
  email: string | null,
  offered: boolean,
): SignInView | null {
  if (status === 'checking' && email === null) return null;
  if (status === 'local-only' && !offered) return null;
  return {
    status,
    email,
    stateText: STATE_TEXT[status],
    badge: BADGES[status] ?? null,
    canSignIn: status === 'expired' || status === 'local-only',
    canSignOut: status !== 'local-only',
  };
}
