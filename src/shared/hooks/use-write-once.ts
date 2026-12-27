import { useCallback, useRef } from 'react';

/** Starts `write`, or does nothing and gives undefined while an earlier one is on its way. */
export type WriteOnce = <T>(write: () => Promise<T>) => Promise<T> | undefined;

/**
 * One write at a time for a button. `isPending` comes a moment after the press, too late for the
 * second press of a double click. Free again however the write ended, also when the Save Tracker
 * kept it: a button that must stay locked until then needs `useKeptSave` too.
 */
export function useWriteOnce(): WriteOnce {
  const writing = useRef(false);
  return useCallback((write) => {
    if (writing.current) return undefined;
    writing.current = true;
    return write().finally(() => {
      writing.current = false;
    });
  }, []);
}
