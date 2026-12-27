import { type Entry, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import { getGroupItems } from '../repositories/recently-deleted-repository';
import { restoreItemsStatements } from '../repositories/recently-deleted-restore';
import { openLoanApp, paid } from './undo-loan-setup';

/** 1,000.00 lent, 500.00 paid; each of `groups` was deleted in one action. `keep` presses an Undo that storage refuses. */
export async function deleted(groups: Readonly<Record<string, readonly Entry[]>>) {
  const app = await openLoanApp([paid('first', 50000), ...Object.values(groups).flat()]);
  for (const [group, rows] of Object.entries(groups)) await app.removeAs(group, ...rows);
  const works = app.storage.transaction.bind(app.storage);
  const undo = (group: string) => act(() => app.hooks.current.undo.mutateAsync(group));
  const keep = async (group: string) => {
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(undo(group)).rejects.toThrow('Not saved yet');
    app.storage.transaction = works;
  };
  const flush = async () => {
    await act(() => app.tracker.flush());
    // The check after a late save runs as an after-step.
    await act(() => app.tracker.finish());
  };
  /** Written past the Save Tracker, so before the Undo that waits. */
  const meanwhile = (...statements: Statement[]) => works(statements);
  /** Restores the item of one Entry in Recently Deleted, past the Save Tracker. */
  const restoredMeanwhile = async (group: string, entryId: string) => {
    const items = await getGroupItems(app.storage, group);
    const item = items.filter(({ id }) => id.endsWith(`:${entryId}`));
    expect(item).toHaveLength(1);
    await works(restoreItemsStatements(item, utcMillis(Date.now())));
  };
  /** From now on `before` runs ahead of each write; returns the number of writes so far. */
  const beforeEachWrite = (before: (nth: number) => Promise<void>) => {
    let writes = 0;
    app.storage.transaction = async (statements) => {
      writes += 1;
      await before(writes);
      await works(statements);
    };
    return () => writes;
  };
  return { app, undo, keep, flush, meanwhile, restoredMeanwhile, beforeEachWrite };
}
