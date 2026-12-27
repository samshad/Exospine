import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { RefusedLater } from '../save/refusals';
import { namesOneChange } from '../save/save-keys';
import type { SaveState } from '../save/save-state';
import { useDatabase } from './database-context';

export function useSaveState(): SaveState {
  const { tracker } = useDatabase();
  return useSyncExternalStore(tracker.subscribe, tracker.getState);
}

interface RefusedSave extends RefusedLater {
  readonly id: number;
}

export interface RefusedSaves {
  /** Oldest first, one per change, each until it is dismissed or the change is saved after all. */
  readonly saves: readonly RefusedSave[];
  /** For a change refused at its press when no page is left to say so (#700). */
  readonly add: (refused: RefusedLater) => void;
  readonly dismiss: (id: number) => void;
  readonly dismissAll: () => void;
}

/**
 * The changes that waited and were refused later (ADR 0048), from the moment this is mounted. Mount
 * it once, above every page: the Save Tracker tells of each refusal a single time.
 */
export function useRefusedSaves(): RefusedSaves {
  const { tracker } = useDatabase();
  const [saves, setSaves] = useState<readonly RefusedSave[]>([]);
  const lastId = useRef(0);

  const add = useCallback((refused: RefusedLater) => {
    lastId.current += 1;
    const save = { ...refused, id: lastId.current };
    const replaces = namesOneChange(save.key);
    setSaves((before) => [...before.filter((other) => !replaces || other.key !== save.key), save]);
  }, []);

  useEffect(() => {
    const offRefused = tracker.onRefused(add);
    const offStored = tracker.onStoredLater((key) => {
      setSaves((before) => before.filter((save) => save.key !== key));
    });
    return () => {
      offRefused();
      offStored();
    };
  }, [tracker, add]);

  const dismiss = useCallback((id: number) => {
    setSaves((before) => before.filter((save) => save.id !== id));
  }, []);
  const dismissAll = useCallback(() => {
    setSaves([]);
  }, []);

  return { saves, add, dismiss, dismissAll };
}
