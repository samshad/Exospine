import type { MutationKey } from '@tanstack/react-query';

import type { SaveTracker } from '../save/save-tracker';

/** The mutations of Restore, Erase All Data and Clear: the gate neither counts nor holds them. */
export const SYNC_ACTION_KEY = ['sync-action'] as const;

export const isSyncAction = (key: MutationKey | undefined): boolean =>
  key?.[0] === SYNC_ACTION_KEY[0];

/** How long to wait for a quiet moment before giving up until the next check. */
const QUIET_MS = 10_000;
/** How long the after-steps of earlier saves may take in one look. */
const SETTLE_MS = 5_000;
const LOOK_AGAIN_MS = 100;
/** The longest the gate stays closed. */
const CLOSED_MS = 15_000;

/**
 * Keeps saves and a merge apart, in one tab. Only the tab that owns the data saves, so
 * no other tab needs to be held.
 */
export interface WriteGate {
  /** What a mutation waits for before it starts; nothing while the gate is open. */
  hold: (key: MutationKey | undefined) => Promise<void> | undefined;
  /** The wait of `whenQuiet` without closing the gate: true in a quiet moment. */
  quiet: (tracker: Pick<SaveTracker, 'settle' | 'getState'>) => Promise<boolean>;
  /**
   * Runs `work` with the gate closed, once no save waits or is under way. Null, with `work` not
   * run: no such moment came in 10 s, a change stayed unsaved after a look, or this tab has
   * stopped. The gate opens when `work` ends or after 15 s, whether or not anyone still waits for
   * the answer.
   */
  whenQuiet: <T>(
    tracker: Pick<SaveTracker, 'settle' | 'getState'>,
    work: () => Promise<T>,
  ) => Promise<{ value: T } | null>;
}

/** `saving`: how many mutations are under way, the waiting ones included. */
export function createWriteGate(saving: () => number): WriteGate {
  let closed: Promise<void> | null = null;

  /** Closes the gate and hands back the one call that opens it again. */
  function shut(): () => void {
    let release = (): void => undefined;
    const mine = new Promise<void>((resolve) => {
      release = resolve;
    });
    closed = mine;
    return () => {
      if (closed === mine) closed = null;
      release();
    };
  }

  /** Waits for a quiet moment and does `then` in it; null when none came. */
  function inQuiet<T>(
    tracker: Pick<SaveTracker, 'settle' | 'getState'>,
    then: () => T,
  ): Promise<T | null> {
    return new Promise((resolve) => {
      let over = false;
      const end = (found: T | null) => {
        over = true;
        clearTimeout(timer);
        resolve(found);
      };
      const timer = setTimeout(() => {
        end(null);
      }, QUIET_MS);
      const look = async (): Promise<void> => {
        const saved = await tracker.settle(SETTLE_MS);
        if (over) return;
        // No `await` from this look to `then`: nothing can start in between.
        const { stopped, unsavedCount } = tracker.getState();
        // A save that does not go through is left to the tracker's own retries.
        if (stopped || (!saved && unsavedCount > 0)) end(null);
        else if (saved && unsavedCount === 0 && closed === null && saving() === 0) end(then());
        else {
          setTimeout(() => {
            if (!over) void look();
          }, LOOK_AGAIN_MS);
        }
      };
      void look();
    });
  }

  return {
    hold: (key) => (closed === null || isSyncAction(key) ? undefined : closed),
    quiet: async (tracker) => (await inQuiet(tracker, () => true)) !== null,
    async whenQuiet<T>(
      tracker: Pick<SaveTracker, 'settle' | 'getState'>,
      work: () => Promise<T>,
    ): Promise<{ value: T } | null> {
      const open = await inQuiet(tracker, shut);
      if (open === null) return null;
      const limit = setTimeout(open, CLOSED_MS);
      try {
        return { value: await work() };
      } finally {
        clearTimeout(limit);
        open();
      }
    },
  };
}
