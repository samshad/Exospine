import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import type { AfterStep } from '../save/after-steps';
import { RETRY_MS } from '../save/save-tracker';

/** Waits between the first three tries of a check: three tries in about 2 s. */
const SHORT_WAITS_MS = [500, 1000] as const;

/** Runs a read that follows a write, and tries it again when it fails. Never give it a write. */
export type ReadAgain = <T>(read: () => Promise<T>) => Promise<T>;

/**
 * `waitMs` gives the wait after each failed try; undefined ends it with `UncheckedSaveError`. A
 * handover cuts the wait short, for one last try.
 */
const readAgain =
  (step: AfterStep, waitMs: (tried: number) => number | undefined): ReadAgain =>
  async (read) => {
    for (let tried = 0; ; tried += 1) {
      const last = step.ending();
      try {
        return await read();
      } catch (error) {
        const ms = last ? undefined : waitMs(tried);
        if (ms === undefined) throw new UncheckedSaveError(error);
        await step.wait(ms);
      }
    }
  };

/** For a press somebody waits on: three tries. */
export const readThreeTimes = (step: AfterStep): ReadAgain =>
  readAgain(step, (tried) => SHORT_WAITS_MS[tried]);

/**
 * For a kept change that was saved late: `onThird` hears that three tries failed, then every 30 s
 * until the read answers or this tab stops saving.
 */
export const readUntilAnswered = (step: AfterStep, onThird: () => void): ReadAgain =>
  readAgain(step, (tried) => {
    if (tried === SHORT_WAITS_MS.length) onThird();
    return SHORT_WAITS_MS[tried] ?? RETRY_MS;
  });
