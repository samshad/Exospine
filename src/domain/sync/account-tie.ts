/**
 * Which Google account a Device syncs with, and whether the signed-in one may touch its Drive.
 */

export interface AccountTie {
  readonly accountId: string;
  readonly email: string;
}

/** `unreadable`: something is stored, so the Device was tied, but to whom cannot be told. */
export type StoredTie = AccountTie | 'unreadable' | null;

export type TieStanding = 'none' | 'same' | 'other' | 'unknown';

/** What the session says about the account; the app's session state fits it. */
export type TieSession =
  | { readonly kind: 'local-only' }
  | {
      readonly kind: 'checking' | 'signed-in' | 'offline' | 'expired';
      readonly accountId: string | null;
    };

/** An unreadable tie is `other`: it may be any account's, so nothing may go to this one. */
export function tieStanding(session: TieSession, tie: StoredTie): TieStanding {
  if (session.kind === 'local-only' || session.accountId === null) return 'unknown';
  if (tie === null) return 'none';
  if (tie === 'unreadable') return 'other';
  return tie.accountId === session.accountId ? 'same' : 'other';
}

export const mayTouchDrive = (standing: TieStanding): boolean =>
  standing === 'none' || standing === 'same';
