/** What the app knows of the sign-in, and what may be asked of the session service. */
import type { SignInOutcome } from '@/shared/lib/login-contract';

export type SessionState =
  | {
      kind: 'checking' | 'signed-in' | 'offline' | 'expired';
      email: string | null;
      accountId: string | null;
    }
  | { kind: 'local-only' };

export type ReturnResult =
  { kind: 'signed-in'; email: string | null } | { kind: 'cancelled' | 'failed' | 'scopes' } | null;

export interface SessionService {
  readonly getState: () => SessionState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Nothing reaches the server before this. Only the first call acts. */
  start(outcome: SignInOutcome | null): Promise<ReturnResult>;
  check(): Promise<void>;
  signIn(hint?: string): Promise<'leaving' | 'saving' | 'offline'>;
  signOut(): Promise<void>;
  /** `fresh` drops the held token first, for one that Drive has refused. */
  getAccessToken(options?: { readonly fresh?: boolean }): Promise<string | null>;
  stop(): void;
}

/** `undefined` when signed out, which differs from every account id and from none. */
export function signedInAccount(state: SessionState): string | null | undefined {
  return state.kind === 'local-only' ? undefined : state.accountId;
}

/** True when there is nothing to tell the listeners. */
export function sameState(one: SessionState, other: SessionState): boolean {
  if (one.kind === 'local-only' || other.kind === 'local-only') return one.kind === other.kind;
  return one.kind === other.kind && one.email === other.email && one.accountId === other.accountId;
}
