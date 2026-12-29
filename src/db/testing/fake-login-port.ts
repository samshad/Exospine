/** The one fake of the login server's browser side. Tests only. */
import { createEmitter } from '@/shared/lib/emitter';
import type { RefreshAnswer } from '@/shared/lib/login-contract';

import type { LoginPort } from '../session/login-port';

export const FAKE_REFRESH_ANSWER: RefreshAnswer = {
  accessToken: 'fake-token',
  expiresIn: 3600,
  email: 'person@example.com',
  accountId: 'account-1',
};

/** `no-connection` makes the call reject. */
type Reply<T> = T | 'no-connection';
type Call = 'refresh' | 'signOut';

export interface FakeLoginPort extends LoginPort {
  /** In order; `leave` carries the hint. */
  readonly calls: readonly { call: Call | 'leave'; hint?: string }[];
  count(call: Call | 'leave'): number;
  /** What every later or held refresh answers. */
  answerRefresh(reply: Reply<{ status: number; body?: unknown }>): void;
  answerSignOut(reply: Reply<{ status: number }>): void;
  /** Keeps back the answers of the calls made from now on, until the returned function runs. */
  hold(call: Call): () => void;
  goOffline(): void;
  /** Tells the listeners, as the browser's `online` event does. */
  goOnline(): void;
}

export function createFakeLoginPort(): FakeLoginPort {
  const calls: FakeLoginPort['calls'][number][] = [];
  const online = createEmitter();
  const held = new Map<Call, Promise<void>>();
  let connected = true;
  let refreshReply: Reply<{ status: number; body?: unknown }> = {
    status: 200,
    body: FAKE_REFRESH_ANSWER,
  };
  let signOutReply: Reply<{ status: number }> = { status: 204 };

  async function answer<T>(call: Call, reply: () => Reply<T>): Promise<T> {
    calls.push({ call });
    await held.get(call);
    const given = reply();
    if (given === 'no-connection') throw new TypeError('Failed to fetch');
    return given;
  }

  return {
    calls,
    count: (call) => calls.filter((made) => made.call === call).length,
    async refresh() {
      const { status, body } = await answer('refresh', () => refreshReply);
      return { status, body: body ?? null };
    },
    signOut: () => answer('signOut', () => signOutReply),
    isOnline: () => connected,
    onOnline: online.subscribe,
    leaveForGoogle(hint) {
      calls.push(hint === undefined ? { call: 'leave' } : { call: 'leave', hint });
    },
    answerRefresh(reply) {
      refreshReply = reply;
    },
    answerSignOut(reply) {
      signOutReply = reply;
    },
    hold(call) {
      let release: () => void = () => undefined;
      held.set(
        call,
        new Promise((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        held.delete(call);
        release();
      };
    },
    goOffline() {
      connected = false;
    },
    goOnline() {
      connected = true;
      online.emit();
    },
  };
}
