import { OTHER_TAB_TEXT } from '@/shared/lib/restore-clear-texts';
import { RetryingSaveError } from '@/shared/lib/retrying-save';

import type { Statement } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { StorageError } from '../client/storage-error';
import type { AfterStep } from '../save/after-steps';
import type { SaveKey } from '../save/save-keys';
import type { SaveTracker } from '../save/save-tracker';

/**
 * Hands a change to the Save Tracker. Rejects with `RetryingSaveError` when the tracker
 * keeps the change, with `RefusedWriteError` when it broke a rule and nothing was stored, with
 * `StorageError` when this tab may no longer save or a `triedOnce` change did not save (the
 * `AnswerLostError` of it stays one). `late`
 * runs once a kept change was saved after all, and a handover waits for it; its own failure is
 * dropped. `step` is the after-step this write belongs to, if any.
 */
export async function saveThroughTracker(
  tracker: SaveTracker,
  key: SaveKey,
  statements: readonly Statement[],
  late?: (step: AfterStep) => Promise<void>,
  step?: AfterStep,
): Promise<void> {
  const result = await tracker.write(key, statements, step);
  if (result.saved) return;
  if (result.refused) throw new RefusedWriteError(result.refused);
  if (result.dropped) {
    const { error } = result.dropped;
    throw error instanceof StorageError ? error : new StorageError(error);
  }
  if (result.stopped) {
    throw new StorageError(new Error(OTHER_TAB_TEXT));
  }
  throw new RetryingSaveError(tracker.settled(key, statements, late));
}
