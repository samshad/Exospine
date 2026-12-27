import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { RefusedWriteError } from '../client/refused-write-error';
import { useRefusedSaves } from '../hooks/use-save-state';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import type { Database } from '../startup/start-database';

/** Two changes under `key` wait and are refused later, then a third is stored; how many messages each time. */
async function messagesUnder(key: SaveKey) {
  const transaction = vi.fn<() => Promise<void>>(() => Promise.resolve());
  const client = {
    query: () => Promise.resolve([]),
    transaction,
    close: () => Promise.resolve(),
  };
  const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
  const { result } = renderHook(() => useRefusedSaves(), {
    wrapper: wrapperFor({ tracker } as Database),
  });
  const refusal = { code: 'account-gone', item: { type: 'loan', name: 'Car' }, others: 0 } as const;
  for (const sql of ['A', 'B']) {
    transaction
      .mockRejectedValueOnce(new Error('disk full'))
      .mockRejectedValueOnce(new RefusedWriteError(refusal));
    await act(async () => {
      await tracker.write(key, [{ sql }]);
      await tracker.flush();
    });
  }
  const refusedTwice = result.current.saves.length;
  await act(() => tracker.write(key, [{ sql: 'C' }]));
  return [refusedTwice, result.current.saves.length];
}

it('one change has one message, and none once it is stored', async () => {
  expect(await messagesUnder(saveKeys.preference('a'))).toEqual([1, 0]);
});

it('imports of two files keep a message each, also when a third is stored', async () => {
  expect(await messagesUnder(saveKeys.csvImport)).toEqual([2, 2]);
});
