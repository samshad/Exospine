import { createEmitter } from '@/shared/lib/emitter';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { useSyncExternalStore } from 'react';

/** What a save still on its way was made from, so that a second press cannot save it twice. */
export interface HeldSaves<Id> {
  /**
   * Holds `ids` until `write` is surely settled: saved or refused, or, once the Save Tracker kept
   * it, saved later or given up. Also when the screen that started it is gone.
   */
  readonly hold: <T>(ids: readonly Id[], write: Promise<T>) => Promise<T>;
  /** Whether one of these is held now: ask it at the press too, which can come before a render. */
  readonly holdsAny: (ids: readonly Id[]) => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  /** Tells which ids a save held once it is saved, now or later; not when refused or given up. */
  readonly onSaved: (listener: (ids: readonly Id[]) => void) => () => void;
}

/** Create it once in a module of the feature that owns it, so that it outlives every screen. */
export function createHeldSaves<Id>(): HeldSaves<Id> {
  /** How many saves hold each id: one that settles does not free what another still holds. */
  const held = new Map<Id, number>();
  const changed = createEmitter();
  const savedIds = createEmitter<readonly Id[]>();
  return {
    hold: (ids, write) => {
      for (const id of ids) held.set(id, (held.get(id) ?? 0) + 1);
      changed.emit();
      const free = (saved: boolean) => {
        for (const id of ids) {
          const left = (held.get(id) ?? 0) - 1;
          if (left > 0) held.set(id, left);
          else held.delete(id);
        }
        changed.emit();
        if (saved) savedIds.emit(ids);
      };
      write.then(
        () => {
          free(true);
        },
        (error: unknown) => {
          if (isRetryingSave(error)) void error.settled.then(free);
          else free(false);
        },
      );
      return write;
    },
    holdsAny: (ids) => ids.some((id) => held.has(id)),
    subscribe: changed.subscribe,
    onSaved: savedIds.subscribe,
  };
}

/** `holdsAny` for a button: it renders again when that changes. */
export function useHoldsAny<Id>(saves: HeldSaves<Id>, ids: readonly Id[]): boolean {
  return useSyncExternalStore(saves.subscribe, () => saves.holdsAny(ids));
}
