import type { Statement } from '../client/db-client';
import { dropsWaiting, type SaveKey } from './save-keys';

type Copy = readonly Statement[];

export interface Waiters {
  /**
   * Resolves once this copy is released: true when it is saved or replaced by a newer one, false
   * when it was lost or the tracker gave up on it. `follow` runs first when it resolves true.
   */
  wait: (key: SaveKey, statements: Copy, follow: () => void) => Promise<boolean>;
  /**
   * Saved: frees each waiter whose copy left `pending`, with false only for a lost one.
   * Not saved: frees all with false.
   */
  release: (saved?: boolean) => void;
}

/** How the try of a copy ended: null is stored, else it was taken off the list unstored. */
type End = { error: unknown } | null;

export interface CopyEnds {
  of: (copy: Copy) => End | undefined;
  /** A copy is written: a clear notes the changes that wait now. */
  written: (key: SaveKey, copy: Copy) => void;
  /** Stored. A clear drops the noted changes that still wait: they are never sent. */
  stored: (key: SaveKey, copy: Copy) => void;
  failed: (copy: Copy, error: unknown) => void;
}

export function createCopyEnds(pending: Map<SaveKey, Copy>): CopyEnds {
  const ends = new WeakMap<Copy, End>();
  const waitedFor = new WeakMap<Copy, [SaveKey, Copy][]>();
  const failed = (copy: Copy, error: unknown) => void ends.set(copy, { error });

  return {
    of: (copy) => ends.get(copy),
    written(key, copy) {
      ends.delete(copy);
      if (dropsWaiting(key)) {
        const others = [...pending].filter(([waiting]) => waiting !== key);
        waitedFor.set(copy, others);
      }
    },
    stored(key, clear) {
      ends.set(clear, null);
      if (!dropsWaiting(key)) return;
      for (const [waiting, copy] of waitedFor.get(clear) ?? []) {
        if (pending.get(waiting) !== copy) continue;
        pending.delete(waiting);
        failed(copy, new Error('Not saved: this device was cleared.'));
      }
    },
    failed,
  };
}

/** The callers of `settled` still waiting for their copy of a change. */
export function createWaiters(
  pending: ReadonlyMap<SaveKey, Copy>,
  lost: (copy: Copy) => boolean,
): Waiters {
  const waiting = new Set<{ key: SaveKey; statements: Copy; done: (saved: boolean) => void }>();

  return {
    wait(key, statements, follow) {
      return new Promise<boolean>((resolve) => {
        const done = (saved: boolean) => {
          if (saved) follow();
          resolve(saved);
        };
        waiting.add({ key, statements, done });
      });
    },
    release(saved = true) {
      for (const waiter of waiting) {
        if (saved && pending.get(waiter.key) === waiter.statements) continue;
        waiting.delete(waiter);
        waiter.done(saved && !lost(waiter.statements));
      }
    },
  };
}
