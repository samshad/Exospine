export interface RetryLimits {
  attempts: number;
  delayMs: number;
}

/** Waits 250 ms between tries, up to 5 s: the tab that gave up the data needs a moment to let go. */
export const OPEN_RETRY: RetryLimits = { attempts: 20, delayMs: 250 };

/**
 * Tries `open` until it works or the attempts run out, then throws the last
 * error. The first try is normal; later tries ask to start over after a failure.
 */
export async function retryOpen<T>(
  open: (forceReinitIfPreviouslyFailed: boolean) => Promise<T>,
  sleep: (ms: number) => Promise<void>,
  limits: RetryLimits,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < limits.attempts; attempt++) {
    if (attempt > 0) await sleep(limits.delayMs);
    try {
      return await open(attempt > 0);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
