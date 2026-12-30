import type { SaveTracker } from './save-tracker';

/** How long a save may stay without an answer before an action gives up. */
export const SAVE_WAIT_MS = 10_000;

/**
 * True when the waiting saves get no answer in 10 s. `settle` and `flush` never end then. A save
 * that is refused is answered, so it is not hanging.
 */
export async function savesHang(tracker: Pick<SaveTracker, 'flush'>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(true);
    }, SAVE_WAIT_MS);
  });
  try {
    return await Promise.race([tracker.flush().then(() => false), late]);
  } finally {
    clearTimeout(timer);
  }
}
