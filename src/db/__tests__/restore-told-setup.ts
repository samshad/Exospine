// What happens between a press and its check, for the "restored" tests (#738).
import { act } from '@testing-library/react';
import { beforeEach, expect, vi } from 'vitest';

import { type RecentlyDeletedItem, utcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import {
  deleteForeverStatements,
  emptyAllStatements,
} from '../repositories/recently-deleted-restore';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import type { waitingDatabase } from './restore-waiting-setup';

export const GONE = { kind: 'gone' } as const;

type Env = ReturnType<typeof waitingDatabase>;

export function meanwhileTools(env: Env) {
  // Two presses of a person are never in the same millisecond; two calls of a test can be.
  beforeEach(() => {
    const real = Date.now.bind(Date);
    let last = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => (last = Math.max(real(), last + 1)));
  });

  const emptied = async (at = Date.now()) =>
    emptyAllStatements(await listAllBinItems(env.database.client), utcMillis(at));

  /** Runs `change` once, after the write that took `item` out of the bin and before its check. */
  const onceOut = (
    item: RecentlyDeletedItem,
    change: (works: Env['storage']['transaction']) => Promise<void>,
  ) => {
    const works = env.storage.transaction.bind(env.storage);
    let done = false;
    env.storage.transaction = async (statements) => {
      await works(statements);
      const left = await env.count(`recently_deleted WHERE id = '${item.id}'`);
      if (done || left !== 0) return;
      done = true;
      await change(works);
    };
  };

  return {
    emptied,
    onceOut,
    write: (statements: readonly Statement[]) => env.storage.transaction(statements),
    /** The bin item of the row, deleted again, then dropped for good. */
    forGood: async (works: Env['storage']['transaction']) => {
      const items = await listAllBinItems(env.database.client);
      await works(items.flatMap((item) => deleteForeverStatements(item, utcMillis(Date.now()))));
    },
    flush: async () => {
      await act(async () => {
        await env.database.tracker.flush();
      });
      expect(env.database.tracker.getState().unsavedCount).toBe(0);
      // The late check of a kept press is not waited for by the flush.
      await act(() => new Promise<void>((done) => setTimeout(done, 100)));
    },
  };
}
