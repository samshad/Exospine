/** Tells whoever holds something of the data that all rows are about to be replaced. */
import type { SaveTracker } from '../save/save-tracker';

export interface DataWatcher {
  /** Just before the write is sent. */
  replacing(): void;
  /** `written` false: refused, failed, or the answer was lost. */
  replaced(written: boolean): void;
  /** For good: this tab gives up the data. */
  stop(): void;
}

interface Watched {
  readonly watchers: Set<DataWatcher>;
  /** Writes under way. */
  replacing: number;
  stopped: boolean;
}

const watchedBy = new WeakMap<SaveTracker, Watched>();

function watchedOf(tracker: SaveTracker): Watched {
  let watched = watchedBy.get(tracker);
  if (!watched) {
    watched = { watchers: new Set(), replacing: 0, stopped: false };
    watchedBy.set(tracker, watched);
  }
  return watched;
}

/** A watcher that comes late is told what it missed: a stop, or the writes under way. */
export function watchData(tracker: SaveTracker, watcher: DataWatcher): void {
  const watched = watchedOf(tracker);
  if (watched.stopped) {
    watcher.stop();
    return;
  }
  watched.watchers.add(watcher);
  for (let told = 0; told < watched.replacing; told += 1) watcher.replacing();
}

/** Runs a write that replaces all rows, and tells the watchers before and after. */
export async function replacingData<T>(tracker: SaveTracker, write: () => Promise<T>): Promise<T> {
  const watched = watchedOf(tracker);
  watched.replacing += 1;
  for (const watcher of watched.watchers) watcher.replacing();
  let written = false;
  try {
    const result = await write();
    written = true;
    return result;
  } finally {
    watched.replacing -= 1;
    for (const watcher of watched.watchers) watcher.replaced(written);
  }
}

export function stopWatchers(tracker: SaveTracker): void {
  const watched = watchedOf(tracker);
  watched.stopped = true;
  for (const watcher of watched.watchers) watcher.stop();
  watched.watchers.clear();
}
