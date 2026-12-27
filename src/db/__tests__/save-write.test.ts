// @vitest-environment node
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { saveThroughTracker } from '../hooks/save-write';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

function trackerWith(failing: boolean) {
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: () => (failing ? Promise.reject(new Error('disk full')) : Promise.resolve()),
    close: () => Promise.resolve(),
  };
  return createSaveTracker({ client, storage: createMemoryStorage() });
}

const key = saveKeys.preference('a');
const statements = [{ sql: 'A' }];

describe('saveThroughTracker', () => {
  it('resolves when the change saves', async () => {
    await expect(saveThroughTracker(trackerWith(false), key, statements)).resolves.toBeUndefined();
  });

  it('rejects with RetryingSaveError when the tracker keeps the change', async () => {
    const error = await saveThroughTracker(trackerWith(true), key, statements).catch(
      (e: unknown) => e,
    );
    expect(isRetryingSave(error)).toBe(true);
  });

  it('rejects with a StorageError that is not retrying when this tab has stopped', async () => {
    const tracker = trackerWith(false);
    tracker.stop();
    const error = await saveThroughTracker(tracker, key, statements).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect(isRetryingSave(error)).toBe(false);
  });

  it('hands a settled promise on the retrying error', async () => {
    const error = await saveThroughTracker(trackerWith(true), key, statements).catch(
      (e: unknown) => e,
    );
    if (!isRetryingSave(error)) throw new Error('expected a retrying error');
    expect(error.settled).toBeInstanceOf(Promise);
  });
});
