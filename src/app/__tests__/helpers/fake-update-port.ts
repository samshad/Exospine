import type { UpdatePort } from '../../update/update-port';

/** A port a test drives: `announce` says an update is ready; `appliedCount` counts `apply` calls. */
export function createFakeUpdatePort(): UpdatePort & {
  announce: () => void;
  appliedCount: () => number;
} {
  const listeners = new Set<() => void>();
  let ready = false;
  let applied = 0;
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isReady: () => ready,
    apply: () => {
      applied += 1;
    },
    announce: () => {
      ready = true;
      for (const listener of listeners) listener();
    },
    appliedCount: () => applied,
  };
}
