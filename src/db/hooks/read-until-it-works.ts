import { RETRY_MS } from '../save/save-tracker';

export const FIRST_WAIT_MS = 2000;

/**
 * Runs `read` until it works: again after 2 s, then with a growing pause of up to `RETRY_MS`. No
 * further try once `still` says no. Never give it a write.
 */
export async function readUntilItWorks(
  read: () => Promise<void>,
  still: () => boolean,
): Promise<void> {
  for (let ms = FIRST_WAIT_MS; still(); ms = Math.min(ms * 2, RETRY_MS)) {
    try {
      await read();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
  }
}
