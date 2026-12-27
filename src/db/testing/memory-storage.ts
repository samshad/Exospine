import { createEmitter, type Emitter } from '@/shared/lib/emitter';

import type { KeyValueStore } from '../save/ports';

export interface MemoryStorage extends KeyValueStore {
  /** A second view on the same values, as another tab of the same browser has one. */
  otherTab(): MemoryStorage;
}

/**
 * A local-storage stand-in that lives in a Map. Tests only. As in the browser, a change is told
 * to every other view and never to the one that made it, and a write that changes nothing is not
 * told at all.
 */
export function createMemoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const values = new Map(Object.entries(initial));
  const views: Emitter<string>[] = [];

  function view(): MemoryStorage {
    const changes = createEmitter<string>();
    views.push(changes);
    const tellOthers = (key: string) => {
      for (const other of views) if (other !== changes) other.emit(key);
    };
    return {
      get: (key) => values.get(key) ?? null,
      set: (key, value) => {
        if (values.get(key) === value) return;
        values.set(key, value);
        tellOthers(key);
      },
      remove: (key) => {
        if (values.delete(key)) tellOthers(key);
      },
      onChange: changes.subscribe,
      otherTab: view,
    };
  }

  return view();
}
