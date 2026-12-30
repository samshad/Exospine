/** Runs and the person's actions share one slot, so that no two of them read and write at once. */
import type { SyncActionResult } from '@/domain/sync/status';

const over = (): void => undefined;

export function createSyncSlot() {
  let last: Promise<unknown> = Promise.resolve();
  let action: { name: string; answer: Promise<unknown> } | null = null;

  /** After all that was asked for before. `work` never rejects the ones after it. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = last.then(work);
    last = next.then(over, over);
    return next;
  }

  return {
    inTurn,
    /**
     * The same action asked again gets the same answer; another one is told `busy`. `refuse` runs
     * before the action waits for its turn: what it answers is the answer, and `work` never starts.
     */
    act<T = SyncActionResult>(
      name: string,
      work: () => Promise<T>,
      refuse?: () => Promise<T | null>,
    ): Promise<T | { readonly kind: 'busy' }> {
      if (action) {
        // One name is one action, so its answer has the same type.
        if (action.name === name) return action.answer as Promise<T>;
        return Promise.resolve({ kind: 'busy' });
      }
      const asked = refuse ? refuse().then((no) => no ?? inTurn(work)) : inTurn(work);
      const answer = asked.finally(() => {
        action = null;
      });
      action = { name, answer };
      return answer;
    },
  };
}
