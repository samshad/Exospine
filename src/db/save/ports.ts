import type { TabMessage } from '../tabs/tab-messages';

/** Browser local storage, as the Save Tracker sees it. A fake stands in for it in tests. */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  /** Tells when another tab changes a key (the window `storage` event). Returns the way to stop. */
  onChange(listener: (key: string) => void): () => void;
}

/** Local storage can be blocked or full; the tracker must never fail because of it. */
export function browserKeyValueStore(): KeyValueStore {
  return {
    get: (key) => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set: (key, value) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        // Nothing more can be done; the banner still shows from memory.
      }
    },
    remove: (key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // Same as above.
      }
    },
    onChange(listener) {
      const handler = (event: StorageEvent) => {
        if (event.key !== null) listener(event.key);
      };
      window.addEventListener('storage', handler);
      return () => {
        window.removeEventListener('storage', handler);
      };
    },
  };
}

/** A held browser lock. `onLost` fires when another tab takes it by force, never after `release`. */
export interface LockHandle {
  release: () => void;
  onLost: (listener: () => void) => void;
}

export interface LockPort {
  /** The lock if nobody holds it, otherwise null. */
  tryAcquire: (name: string) => Promise<LockHandle | null>;
  /** Takes the lock from whoever holds it. */
  steal: (name: string) => Promise<LockHandle>;
}

/** What tabs say to each other (see `TabMessage`). */
export interface ChannelPort {
  post: (message: TabMessage) => void;
  onMessage: (listener: (message: TabMessage) => void) => () => void;
  close: () => void;
}
