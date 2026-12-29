import { deviceNow } from '@/shared/lib/device-clock';
import { createEmitter } from '@/shared/lib/emitter';
import type { RefreshAnswer, SignInOutcome } from '@/shared/lib/login-contract';

import { isCount, isRecord, isText } from '../repositories/json-guards';
import type { KeyValueStore } from '../save/ports';
import type { SaveTracker } from '../save/save-tracker';
import { LOGIN_WAIT_MS, type LoginPort } from './login-port';
import { createSessionMemory } from './session-note';
import { createTimeLimits } from './time-limits';

export type SessionState =
  | { kind: 'checking'; email: string | null }
  | { kind: 'signed-in' | 'offline' | 'expired'; email: string | null }
  | { kind: 'local-only' };

export type ReturnResult =
  { kind: 'signed-in'; email: string | null } | { kind: 'cancelled' | 'failed' | 'scopes' } | null;

export interface SessionService {
  readonly getState: () => SessionState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Nothing reaches the server before this. Only the first call acts. */
  start(outcome: SignInOutcome | null): Promise<ReturnResult>;
  check(): Promise<void>;
  signIn(hint?: string): Promise<'leaving' | 'saving'>;
  signOut(): Promise<void>;
  getAccessToken(): Promise<string | null>;
  stop(): void;
}

/** How long a press on "Sign in with Google" waits for the saves. */
const SAVE_WAIT_MS = 5_000;
/** A token is given up this long before Google ends it. */
const TOKEN_MARGIN_MS = 60_000;

/** The body of a 200 answer, or null when it cannot be read. */
function readRefreshAnswer(value: unknown): RefreshAnswer | null {
  if (!isRecord(value)) return null;
  const { accessToken, expiresIn, email, accountId } = value;
  if (!isText(accessToken) || !isText(email) || !isText(accountId)) return null;
  if (!isCount(expiresIn) || !Number.isFinite(expiresIn)) return null;
  return { accessToken, expiresIn, email, accountId };
}

type Refreshed = 'signed-in' | 'expired' | 'offline' | 'ignored';

export function createSessionService(deps: {
  login: LoginPort;
  storage: KeyValueStore;
  tracker: Pick<SaveTracker, 'settle'>;
}): SessionService {
  const { login, tracker } = deps;
  const memory = createSessionMemory(deps.storage);
  const limits = createTimeLimits();
  const changed = createEmitter();
  let started = false;
  let stopped = false;
  // A function, so a stop during an await is not narrowed away.
  const isStopped = () => stopped;
  // Raised by a sign-out and a stop: an answer asked for before changes nothing.
  let epoch = 0;
  let token: { value: string; from: number; until: number } | null = null;
  let refreshing: Promise<Refreshed> | null = null;
  let signingOut: Promise<void> | null = null;
  let stopListening: (() => void) | null = null;

  const first = memory.readNote();
  let state: SessionState =
    first && !memory.signOutPending.isSet()
      ? { kind: 'checking', email: first.email }
      : { kind: 'local-only' };

  function publish(next: SessionState): void {
    const email = (of: SessionState) => (of.kind === 'local-only' ? null : of.email);
    if (next.kind === state.kind && email(next) === email(state)) return;
    state = next;
    changed.emit();
  }

  /** The server's answer; null counts as no connection. */
  function ask<T>(call: () => Promise<T>): Promise<T | null> {
    return login.isOnline() ? limits.within(LOGIN_WAIT_MS, call) : Promise.resolve(null);
  }

  function mayAsk(): boolean {
    return started && !stopped && state.kind !== 'local-only' && !memory.signOutPending.isSet();
  }

  function reusable(): boolean {
    const now = deviceNow();
    return token !== null && now >= token.from && now < token.until;
  }

  /** `fresh`: the first refresh of a new sign-in, where 401 means it never took. */
  async function askForToken(fresh: boolean): Promise<Refreshed> {
    const at = epoch;
    const answer = await ask(() => login.refresh());
    if (at !== epoch) return 'ignored';
    const body = answer?.status === 200 ? readRefreshAnswer(answer.body) : null;
    if (body) {
      const { accessToken, expiresIn, email, accountId } = body;
      const from = deviceNow();
      token = { value: accessToken, from, until: from + expiresIn * 1000 - TOKEN_MARGIN_MS };
      memory.writeNote({ email, accountId });
      publish({ kind: 'signed-in', email });
      return 'signed-in';
    }
    const email = memory.readNote()?.email ?? null;
    if (answer?.status !== 401) {
      publish({ kind: 'offline', email });
      return 'offline';
    }
    token = null;
    if (fresh) memory.removeNote();
    publish(fresh ? { kind: 'local-only' } : { kind: 'expired', email });
    return 'expired';
  }

  /** One refresh at a time, shared by all callers. */
  function refresh(fresh = false): Promise<Refreshed> {
    refreshing ??= askForToken(fresh).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  /** Sends the waiting sign-out, after any refresh, so a late answer cannot put the cookie back. */
  function sendSignOut(): Promise<void> {
    signingOut ??= (async () => {
      await refreshing;
      if (stopped || !memory.signOutPending.isSet()) return;
      const answer = await ask(() => login.signOut());
      if (!isStopped() && answer?.status === 204) memory.signOutPending.clear();
    })().finally(() => {
      signingOut = null;
    });
    return signingOut;
  }

  async function check(): Promise<void> {
    if (mayAsk() && !reusable()) await refresh();
  }

  async function backOnline(): Promise<void> {
    if (started && memory.signOutPending.isSet()) await sendSignOut();
    await check();
  }

  /** What a start does when no new sign-in came back. */
  async function resume(): Promise<null> {
    if (memory.signOutPending.isSet()) {
      publish({ kind: 'local-only' });
      await sendSignOut();
    } else if (memory.readNote()) await refresh();
    else publish({ kind: 'local-only' });
    return null;
  }

  async function takeSignIn(): Promise<ReturnResult> {
    memory.signOutPending.clear();
    memory.writeNote({ email: null, accountId: null });
    token = null;
    publish({ kind: 'checking', email: null });
    const result = await refresh(true);
    if (result === 'ignored') return null;
    if (result === 'expired') return { kind: 'failed' };
    return { kind: 'signed-in', email: memory.readNote()?.email ?? null };
  }

  return {
    getState: () => state,
    subscribe: changed.subscribe,
    start(outcome) {
      if (started || stopped) return Promise.resolve(null);
      started = true;
      const asked = memory.signInStarted.isSet();
      memory.signInStarted.clear();
      stopListening = login.onOnline(() => void backOnline());
      // `ok` over a waiting sign-out, with no sign-in asked for, is only the address opened again.
      if (outcome === 'ok' && (asked || !memory.signOutPending.isSet())) return takeSignIn();
      const resumed = resume();
      if (outcome === null || outcome === 'ok') return resumed;
      return Promise.resolve({ kind: outcome });
    },
    check,
    async signIn(hint) {
      const at = epoch;
      await signingOut;
      const saved = await limits.within(SAVE_WAIT_MS, () => tracker.settle(SAVE_WAIT_MS));
      // A sign-out or a stop pressed meanwhile wins.
      if (!saved || stopped || at !== epoch) return 'saving';
      memory.signInStarted.set();
      login.leaveForGoogle(hint);
      return 'leaving';
    },
    signOut() {
      memory.signInStarted.clear();
      // Never signed in, or signed out already: nothing to tell the server.
      if (state.kind === 'local-only' && !memory.readNote()) return Promise.resolve();
      epoch += 1;
      token = null;
      memory.removeNote();
      memory.signOutPending.set();
      publish({ kind: 'local-only' });
      // Left for the next start, here or in the tab that took over.
      return started && !stopped ? sendSignOut() : Promise.resolve();
    },
    async getAccessToken() {
      if (!mayAsk()) return null;
      if (reusable()) return token?.value ?? null;
      const result = await refresh();
      return result === 'signed-in' ? (token?.value ?? null) : null;
    },
    stop() {
      stopped = true;
      epoch += 1;
      token = null;
      stopListening?.();
      stopListening = null;
      limits.endAll();
    },
  };
}
