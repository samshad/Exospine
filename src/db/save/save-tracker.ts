import { createEmitter } from '@/shared/lib/emitter';

import type { DbClient, Statement } from '../client/db-client';
import { type Refusal, RefusedWriteError } from '../client/refused-write-error';
import { type AfterStep, type AfterSteps, createAfterSteps } from './after-steps';
import { createNotices, NOTICE_MS } from './notices';
import type { KeyValueStore } from './ports';
import { createRefusals, type Refusals } from './refusals';
import { NOT_SAVED_TEXT, type SaveKey, savesUnchecked, triedOnce } from './save-keys';
import type { SaveState } from './save-state';
import { settle } from './settle';
import { nextTry } from './turns';
import { createCopyEnds, createWaiters } from './waiters';

export { NOTICE_MS };
export const RETRY_MS = 30_000;

export const UNSAVED_KEY = 'exospine.unsavedCount';
export const LOST_KEY = 'exospine.lostCount';

/**
 * `stopped`: this tab no longer owns the data, so the change was not kept and will not be retried.
 * `refused`: the change broke a rule; nothing of it was stored and it will not be retried.
 * `dropped`: a `triedOnce` change did not save; it will not be retried.
 */
export interface WriteResult {
  saved: boolean;
  stopped?: true;
  refused?: Refusal;
  dropped?: { error: unknown };
}

export interface SaveTracker extends Pick<Refusals, 'onRefused' | 'onStoredLater'> {
  /**
   * Saves now; a failure keeps the newest copy and retries every `RETRY_MS` (a `triedOnce` key is
   * dropped instead); a refused one is
   * dropped, unless a newer copy arrived meanwhile: then that one is tried and decides. A write
   * after `stop()` is refused and counted as lost. `step`: the after-step that writes this instead
   * of a change known not to be written; the two count as one.
   */
  write(key: SaveKey, statements: readonly Statement[], step?: AfterStep): Promise<WriteResult>;
  /** Runs a write with the check that follows it, so that a handover waits for both. */
  after: AfterSteps['run'];
  /** Tries every pending change once, as `nextTry` orders them; true when nothing is left unsaved. */
  flush(): Promise<boolean>;
  /**
   * `flush()`, then the after-steps, again until nothing waits and no step is open; false when
   * something stays unsaved or a step is still open after `ms`. The deadline covers the
   * after-steps only; a save that never answers holds it, as it holds `flush()`. Whoever may write
   * again must do it inside `after`, opened before its first write, or `settle` does not see it.
   */
  settle(ms: number): Promise<boolean>;
  /**
   * Before a handover: `flush()`, then the after-steps of what was saved. Storage that does not
   * answer never ends it; the other tab then takes the lock (`yieldWaitMs`) and this one stops.
   */
  finish(): Promise<void>;
  /** No more writes (this tab lost ownership). */
  stop(): void;
  /** Clears pending writes, retry timers, and persisted unsaved/lost counters. */
  reset(): void;
  dismissLost: () => void;
  /**
   * Resolves true once this copy of the change is saved or replaced by a newer one (as `write`
   * counts it), false when it is refused or dropped, or the tracker stops or resets with it still pending.
   * `late` runs as an after-step once it is saved; its failure is dropped. It never runs for a copy
   * that a newer one replaced: what follows is up to the newer one.
   * For a `triedOnce` copy that a newer press replaced before its try this says nothing true about
   * that copy; ask `write`.
   */
  settled(
    key: SaveKey,
    statements: readonly Statement[],
    late?: (step: AfterStep) => Promise<void>,
  ): Promise<boolean>;
  /** The copy of this change that still waits to be saved, if any. */
  waiting: (key: SaveKey) => readonly Statement[] | undefined;
  getState: () => SaveState;
  subscribe: (listener: () => void) => () => void;
  /** Called when a save fails, at most once per `NOTICE_MS`. */
  onNotice: (listener: () => void) => () => void;
}

/** Nothing unsaved and nothing lost. */
const CLEARED = {
  status: 'idle',
  unsavedCount: 0,
  lostFromLastSession: 0,
  failedSinceIdle: false,
} as const satisfies Partial<SaveState>;

export function readCount(storage: KeyValueStore, key: string): number {
  const count = Number.parseInt(storage.get(key) ?? '', 10);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function createSaveTracker(deps: { client: DbClient; storage: KeyValueStore }): SaveTracker {
  const { client, storage } = deps;
  // Keyed by what is being changed, so a newer write replaces an unsaved older one.
  const pending = new Map<SaveKey, readonly Statement[]>();
  const changed = createEmitter();
  const notices = createNotices();
  const steps = createAfterSteps(keepCount);
  const refusals = createRefusals();
  const ends = createCopyEnds(pending);
  const lostCopy = (copy: readonly Statement[]) => refusals.has(copy) || Boolean(ends.of(copy));
  const waiters = createWaiters(pending, lostCopy);
  let stopped = false;
  // A function, so a stop during an await is not narrowed away.
  const isStopped = () => stopped;
  let running: Promise<boolean> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const lost = readCount(storage, LOST_KEY) + readCount(storage, UNSAVED_KEY);
  if (lost > 0) storage.set(LOST_KEY, String(lost));
  storage.set(UNSAVED_KEY, '0');

  let state: SaveState = {
    status: 'idle',
    unsavedCount: 0,
    lostFromLastSession: lost,
    stopped: false,
    failedSinceIdle: false,
  };

  // Another tab (one that lost the data) raised the lost count after this tab started.
  storage.onChange((key) => {
    if (key === LOST_KEY && !isStopped())
      publish({ lostFromLastSession: readCount(storage, LOST_KEY) });
  });

  /** One more change that the next start has to tell of. */
  function addLost(): void {
    storage.set(LOST_KEY, String(readCount(storage, LOST_KEY) + 1));
  }

  /** For the next start: what is pending, and what is known not to be written. */
  function keepCount(): void {
    // After stop the next tab owns this key.
    if (!isStopped()) storage.set(UNSAVED_KEY, String(pending.size + steps.count()));
  }

  function publish(patch: Partial<SaveState>): void {
    const next = { ...state, ...patch };
    if (next.unsavedCount === 0) next.failedSinceIdle = false;
    else if (next.status === 'failing') next.failedSinceIdle = true;
    if (
      next.status === state.status &&
      next.stopped === state.stopped &&
      next.unsavedCount === state.unsavedCount &&
      next.lostFromLastSession === state.lostFromLastSession &&
      next.failedSinceIdle === state.failedSinceIdle
    ) {
      return;
    }
    state = next;
    keepCount();
    changed.emit();
  }

  function clearRetry(): void {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }

  /**
   * One try. If it has not answered in `RETRY_MS`, say so (not for a `triedOnce` key: nothing
   * retries it); it is never sent twice meanwhile.
   */
  async function attempt(key: SaveKey, statements: readonly Statement[]): Promise<void> {
    const slow = () => {
      publish({ status: 'failing', unsavedCount: pending.size });
      notices.raise();
    };
    const watchdog = triedOnce(key) ? undefined : setTimeout(slow, RETRY_MS);
    try {
      if (savesUnchecked(key)) await client.transaction(statements, { unchecked: true });
      else await client.transaction(statements);
    } finally {
      clearTimeout(watchdog);
    }
  }

  async function drain(): Promise<boolean> {
    // Yield first, so `running` is set before any outcome can clear it.
    await Promise.resolve();
    clearRetry();
    publish({ status: 'busy' });
    // What this pass has tried, so each change is tried once however often it fails.
    const tried = new Map<SaveKey, readonly Statement[]>();
    for (;;) {
      const next = nextTry(pending, tried);
      if (!next) break;
      const [key, statements] = next;
      if (stopped) {
        publish({ status: 'failing', unsavedCount: pending.size });
        running = null;
        return false;
      }
      tried.set(key, statements);
      try {
        await attempt(key, statements);
        ends.stored(key, statements);
        refusals.stored(key);
      } catch (error) {
        const refused = error instanceof RefusedWriteError ? error.refused : undefined;
        if (triedOnce(key)) ends.failed(statements, error);
        else if (!refused) continue;
        if (pending.get(key) !== statements) continue;
        pending.delete(key);
        // After a stop the change is still in the unsaved count that the next tab reads.
        if (refused && refusals.add(key, statements, refused) && !isStopped()) addLost();
      }
      // A newer copy of the same change may have arrived while saving; keep it.
      if (pending.get(key) === statements) pending.delete(key);
      publish({ unsavedCount: pending.size });
      waiters.release();
    }
    if (pending.size > 0) {
      publish({ status: 'failing', unsavedCount: pending.size });
      notices.raise();
      if (!isStopped()) retryTimer = setTimeout(() => void flush(), RETRY_MS);
      running = null;
      return false;
    }
    publish({ status: 'idle', unsavedCount: 0 });
    running = null;
    return true;
  }

  function flush(): Promise<boolean> {
    if (stopped) return Promise.resolve(pending.size === 0);
    if (pending.size === 0) return Promise.resolve(true);
    running ??= drain();
    return running;
  }

  return {
    async write(key, statements, step) {
      const counted = step !== undefined && steps.release(step);
      if (stopped) {
        if (!counted) addLost();
        return { saved: false, stopped: true };
      }
      ends.written(key, statements);
      pending.set(key, statements);
      publish({ unsavedCount: pending.size });
      if (counted) keepCount();
      waiters.release();
      const refused = await refusals.press(statements, flush);
      if (refused) return { saved: false, refused };
      if (triedOnce(key)) {
        // Only its own try counts: a newer copy that replaced it says nothing about it.
        const end = ends.of(statements);
        if (end === null) return { saved: true };
        if (end) return { saved: false, dropped: end };
        if (!isStopped()) return { saved: false, dropped: { error: new Error(NOT_SAVED_TEXT) } };
      }
      // Replaced by a newer copy counts as handled; only this copy still waiting is unsaved.
      else if (pending.get(key) !== statements) return { saved: true };
      return isStopped() ? { saved: false, stopped: true } : { saved: false };
    },
    after: steps.run,
    flush,
    settle: (ms) => settle(ms, { flush, steps, waiting: () => pending.size > 0 }),
    async finish() {
      refusals.end();
      await flush();
      await steps.finish();
    },
    stop() {
      stopped = true;
      refusals.end();
      clearRetry();
      waiters.release(false);
      steps.stop();
      publish({ stopped: true });
    },
    settled(key, statements, late) {
      // Opened in the same turn as the save, so that a handover never misses it.
      const follow = () => {
        if (late && !pending.has(key))
          void steps.run((step) => Promise.resolve().then(() => late(step))).catch(() => undefined);
      };
      if (pending.get(key) !== statements) {
        if (lostCopy(statements)) return Promise.resolve(false);
        follow();
        return Promise.resolve(true);
      }
      if (stopped) return Promise.resolve(false);
      return waiters.wait(key, statements, follow);
    },
    reset() {
      waiters.release(false);
      pending.clear();
      refusals.reset();
      steps.reset();
      clearRetry();
      notices.reset();
      storage.remove(LOST_KEY);
      if (stopped) {
        storage.remove(UNSAVED_KEY);
        state = { ...state, ...CLEARED };
        changed.emit();
        return;
      }
      storage.set(UNSAVED_KEY, '0');
      publish(CLEARED);
    },
    dismissLost() {
      storage.remove(LOST_KEY);
      publish({ lostFromLastSession: 0 });
    },
    waiting: (key) => pending.get(key),
    getState: () => state,
    subscribe: changed.subscribe,
    onNotice: notices.subscribe,
    onRefused: refusals.onRefused,
    onStoredLater: refusals.onStoredLater,
  };
}
