/** What every fake of Drive can be told to do to its requests. Tests only. */
import { err } from '@/domain/result';

import type { DriveError, DriveFault, DriveResult } from '../sync/drive-port';
import { createHolds } from './holds';

export interface FakeControls<Op extends string> {
  /** One entry per request, in order. */
  readonly calls: readonly Op[];
  /** One request of `op` fails and changes nothing, after `skip` more that work. */
  failNext(op: Op, fault: DriveFault, at?: { skip?: number; retryAfterMs?: number }): void;
  /** One request of `op` is done, but its answer never arrives: `offline`. */
  loseAnswer(op: Op, at?: { skip?: number }): void;
  /** Keeps back the requests of `op` made from now on, until the returned function runs. */
  hold(op: Op): () => void;
  /** Every request answers `offline` until `goOnline`. */
  goOffline(): void;
  goOnline(): void;
}

interface Planned<Op> {
  readonly op: Op;
  skip: number;
  readonly error: DriveError;
  readonly done: boolean;
}

/** Resolves with `wait`, or at once when `signal` aborts. */
function waitOrAbort(wait: Promise<void>, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const end = () => {
      signal.removeEventListener('abort', end);
      resolve();
    };
    signal.addEventListener('abort', end);
    void wait.then(end);
  });
}

export function createFakeRequests<Op extends string>() {
  const calls: Op[] = [];
  const planned: Planned<Op>[] = [];
  const holds = createHolds<Op>();
  let online = true;

  /**
   * One request: it waits while held, then works unless a fault was set for it. One that
   * `signal` aborts before then does no work and answers `failed`.
   */
  async function request<T>(
    op: Op,
    work: () => DriveResult<T>,
    signal?: AbortSignal,
  ): Promise<DriveResult<T>> {
    calls.push(op);
    const wait = holds.wait(op);
    await (wait && signal ? waitOrAbort(wait, signal) : wait);
    if (signal?.aborted) return err({ fault: 'failed' });
    if (!online) return err({ fault: 'offline' });
    const at = planned.findIndex((plan) => plan.op === op);
    const plan = planned[at];
    if (!plan) return work();
    if (plan.skip > 0) {
      plan.skip -= 1;
      return work();
    }
    planned.splice(at, 1);
    if (plan.done) work();
    return err(plan.error);
  }

  const controls: FakeControls<Op> = {
    calls,
    failNext(op, fault, { skip = 0, retryAfterMs } = {}) {
      const error = retryAfterMs === undefined ? { fault } : { fault, retryAfterMs };
      planned.push({ op, skip, error, done: false });
    },
    loseAnswer(op, { skip = 0 } = {}) {
      planned.push({ op, skip, error: { fault: 'offline' }, done: true });
    },
    hold: holds.hold,
    goOffline() {
      online = false;
    },
    goOnline() {
      online = true;
    },
  };

  return { request, controls };
}
