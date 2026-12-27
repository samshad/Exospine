import { createEmitter } from '@/shared/lib/emitter';

import type { Statement } from '../client/db-client';
import type { Refusal } from '../client/refused-write-error';
import { namesOneChange, type SaveKey } from './save-keys';

type Copy = readonly Statement[];

export interface RefusedLater {
  readonly key: SaveKey;
  readonly refusal: Refusal;
}

export interface Refusals {
  /** Runs one press of a write; resolves with the refusal of its copy while it was open, if any. */
  press: (copy: Copy, work: () => Promise<unknown>) => Promise<Refusal | undefined>;
  /**
   * This copy broke a rule and is dropped. The presses still open on it hear it, else `onRefused`.
   * True when this tab is handing over: the next start has to tell of it.
   */
  add: (key: SaveKey, copy: Copy, refused: Refusal) => boolean;
  /** A write with this key was stored: `onStoredLater` hears it if `onRefused` had told of the key. */
  stored: (key: SaveKey) => void;
  /** True for a copy that was dropped here and not written again since. */
  has: (copy: Copy) => boolean;
  /** This tab hands over or stopped: nobody looks at it any more, so `onRefused` stays quiet. */
  end: () => void;
  /** Forgets which keys were told of. */
  reset: () => void;
  /** Called once for a kept change that a later try refused, when its press is over. */
  onRefused: (listener: (refused: RefusedLater) => void) => () => void;
  /** Called with the key when a change that `onRefused` told of is stored after all. */
  onStoredLater: (listener: (key: SaveKey) => void) => () => void;
}

/** The refused changes of one Save Tracker, and who hears of each: the press, or `onRefused`. */
export function createRefusals(): Refusals {
  const dropped = new WeakSet<Copy>();
  const presses = new Set<{ copy: Copy; refused?: Refusal }>();
  const heard = createEmitter<RefusedLater>();
  const storedLater = createEmitter<SaveKey>();
  // The keys `onRefused` told of and that were not stored since.
  const told = new Set<SaveKey>();
  let ending = false;

  return {
    async press(copy, work) {
      dropped.delete(copy);
      const press: { copy: Copy; refused?: Refusal } = { copy };
      presses.add(press);
      try {
        await work();
      } finally {
        presses.delete(press);
      }
      return press.refused;
    },
    add(key, copy, refused) {
      dropped.add(copy);
      const open = [...presses].filter((press) => press.copy === copy);
      for (const press of open) press.refused = refused;
      if (open.length === 0 && !ending) {
        if (namesOneChange(key)) told.add(key);
        heard.emit({ key, refusal: refused });
      }
      return ending;
    },
    stored(key) {
      if (told.delete(key)) storedLater.emit(key);
    },
    has: (copy) => dropped.has(copy),
    end() {
      ending = true;
    },
    reset() {
      told.clear();
    },
    onRefused: heard.subscribe,
    onStoredLater: storedLater.subscribe,
  };
}
