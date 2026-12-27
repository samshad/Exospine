import { clearHistorySessions, sealHistorySessions } from '@/shared/lib/history-session';
import { newId } from '@/shared/lib/new-id';

import type { KeyValueStore } from '../save/ports';

/** Local storage: a random mark, new at each clear. It tells nothing about the person. */
export const CLEARED_KEY = 'exospine.clearedMark';
/** Session storage: the last mark this tab acted on. */
export const CLEAR_SEEN_KEY = 'exospine.clearSeen';

/** The same, in memory: blocked session storage must not make a tab reload for ever. */
let held: string | null = null;

function seen(): string | null {
  try {
    return window.sessionStorage.getItem(CLEAR_SEEN_KEY);
  } catch {
    return null;
  }
}

function setSeen(mark: string): void {
  held = mark;
  try {
    window.sessionStorage.setItem(CLEAR_SEEN_KEY, mark);
  } catch {
    // The copy in memory is enough until the next load.
  }
}

/** After a clear: empties this tab's session parts and marks the Device for the other tabs. */
export function announceDeviceCleared(storage: KeyValueStore): void {
  clearHistorySessions();
  const mark = newId();
  storage.set(CLEARED_KEY, mark);
  // Read back: a full or blocked store kept the old mark, which must not wipe this tab again.
  setSeen(storage.get(CLEARED_KEY) ?? mark);
}

/**
 * Acts on a clear made in another tab: at start, for a mark this tab never saw; later, by sealing
 * the session parts and reloading. `pageshow` and `visibilitychange` catch a tab that slept
 * through the `storage` event.
 */
export function watchDeviceCleared(storage: KeyValueStore, reload: () => void): void {
  const first = storage.get(CLEARED_KEY);
  if (first !== null) {
    if (first !== seen()) clearHistorySessions();
    setSeen(first);
  }
  const check = () => {
    const mark = storage.get(CLEARED_KEY);
    if (mark === null || mark === held) return;
    sealHistorySessions();
    setSeen(mark);
    reload();
  };
  storage.onChange((key) => {
    if (key === CLEARED_KEY) check();
  });
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
}
