import { useCallback, useEffect, useRef, useState } from 'react';

import { useUpdatePort, useUpdateReady } from './update-port';

interface UpdateSaves {
  /** Nothing is waiting to be saved. */
  readonly settled: boolean;
  /** Asks the save queue to try now. */
  readonly flush: () => void;
}

/** Reload waits for every change to save, then applies the update once; it never reloads by itself. */
export function useUpdateReload(saves: UpdateSaves): {
  ready: boolean;
  busy: boolean;
  reload: () => void;
} {
  const port = useUpdatePort();
  const ready = useUpdateReady();
  const [waiting, setWaiting] = useState(false);
  const applied = useRef(false);
  const { settled, flush } = saves;

  useEffect(() => {
    if (!waiting || !settled || applied.current) return;
    applied.current = true;
    // No new version waits when a Sync notice asked: a plain reload makes the app look for one.
    if (ready) port.apply();
    else window.location.reload();
  }, [waiting, settled, ready, port]);

  const reload = useCallback(() => {
    setWaiting(true);
    flush();
  }, [flush]);

  return { ready, busy: waiting, reload };
}
