import { useCallback, useEffect, useState } from 'react';

export interface StoragePersistenceState {
  /** `true` if storage is persisted, `false` if not, `null` while loading or unsupported. */
  persisted: boolean | null;
  /** `true` when `navigator.storage.persist` is available. */
  supported: boolean;
  /** `true` while checking or requesting persistence. */
  isPending: boolean;
  /** Requests persistent storage via `navigator.storage.persist()` and updates `persisted`. */
  requestPersistence: () => Promise<boolean>;
}

function hasStoragePersistence(): boolean {
  if (typeof navigator === 'undefined') return false;
  const storage = navigator.storage as StorageManager | undefined;
  return typeof storage?.persisted === 'function' && typeof storage.persist === 'function';
}

/** Reads `navigator.storage.persisted()` on mount and exposes `requestPersistence()`. */
export function useStoragePersistence(): StoragePersistenceState {
  const supported = hasStoragePersistence();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [isPending, setIsPending] = useState<boolean>(supported);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    void navigator.storage
      .persisted()
      .then((value) => {
        if (!cancelled) setPersisted(value);
      })
      .catch(() => {
        if (!cancelled) setPersisted(false);
      })
      .finally(() => {
        if (!cancelled) setIsPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supported]);

  const requestPersistence = useCallback(async (): Promise<boolean> => {
    if (!hasStoragePersistence()) return false;
    setIsPending(true);
    try {
      const granted = await navigator.storage.persist();
      setPersisted(granted);
      return granted;
    } catch {
      return false;
    } finally {
      setIsPending(false);
    }
  }, []);

  return { persisted, supported, isPending, requestPersistence };
}
