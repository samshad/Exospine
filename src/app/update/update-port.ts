import { createContext, useContext, useSyncExternalStore } from 'react';

/** The one shared update port: the banner reads only this; tests pass a fake. */
export interface UpdatePort {
  readonly subscribe: (listener: () => void) => () => void;
  readonly isReady: () => boolean;
  /** Activates the waiting version and reloads the page. */
  readonly apply: () => void;
}

/** The port when nothing watches for updates (tests, dev): never ready. */
export const NO_UPDATES: UpdatePort = {
  subscribe: () => () => undefined,
  isReady: () => false,
  apply: () => undefined,
};

export const UpdatePortContext = createContext<UpdatePort>(NO_UPDATES);

export function useUpdatePort(): UpdatePort {
  return useContext(UpdatePortContext);
}

/** True once a new version is waiting. */
export function useUpdateReady(): boolean {
  const port = useUpdatePort();
  return useSyncExternalStore(port.subscribe, port.isReady);
}
