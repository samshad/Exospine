import { createTimeLimits } from '../session/time-limits';
import type { SaveTracker } from './save-tracker';

/** How long a save may stay without an answer before an action gives up. */
export const SAVE_WAIT_MS = 10_000;

const limits = createTimeLimits();

/**
 * True when the waiting saves get no answer in 10 s. `settle` and `flush` never end then. A save
 * that is refused is answered, so it is not hanging.
 */
export async function savesHang(tracker: Pick<SaveTracker, 'flush'>): Promise<boolean> {
  return (await limits.within(SAVE_WAIT_MS, () => tracker.flush())) === null;
}

/**
 * `settle`, or null when it does not end in 10 s: its own limit covers the after-steps only, and
 * one of them may write a save that gets no answer.
 */
export function settleInTime(tracker: Pick<SaveTracker, 'settle'>): Promise<boolean | null> {
  return limits.within(SAVE_WAIT_MS, () => tracker.settle(5_000));
}
