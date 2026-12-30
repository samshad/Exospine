/** Runs and the person's actions share one slot, so that no two of them read and write at once. */
import type { SyncActionResult } from '@/domain/sync/status';

const over = (): void => undefined;

export function createSyncSlot() {
  let last: Promise<unknown> = Promise.resolve();
  let action: { name: string; answer: Promise<SyncActionResult> } | null = null;

  /** After all that was asked for before. `work` never rejects the ones after it. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = last.then(work);
    last = next.then(over, over);
    return next;
  }

  return {
    inTurn,
    /** The same action asked again gets the same answer; another one is told `busy`. */
    act(name: string, work: () => Promise<SyncActionResult>): Promise<SyncActionResult> {
      if (action) {
        return action.name === name ? action.answer : Promise.resolve({ kind: 'busy' });
      }
      const answer = inTurn(work).finally(() => {
        action = null;
      });
      action = { name, answer };
      return answer;
    },
  };
}
