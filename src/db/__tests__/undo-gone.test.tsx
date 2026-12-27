// An Undo that brings nothing back because the thing is gone for good says so (#738).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildDeleteBundle, type CategoryId, type DeleteTarget, utcMillis } from '@/domain';
import { UndoGoneError } from '@/shared/lib/undo-gone';

import { type LateUndoGroup, useUndoGroup } from '../hooks/use-undo-group';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { AccountGoneUndoError } from '../repositories/recently-deleted-undo-group';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { failReads } from '../testing/fail-reads';
import { wrapperFor } from '../testing/query-wrapper';
import { meanwhileTools } from './restore-told-setup';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const tools = meanwhileTools(env);
const onLate = vi.fn<(late: LateUndoGroup) => void>();
let hook: { readonly current: ReturnType<typeof useUndoGroup> };

beforeEach(() => {
  onLate.mockReset();
  hook = renderHook(() => useUndoGroup(onLate), { wrapper: wrapperFor(env.database) }).result;
});

/** Read by the plan of an Undo and by the check after its write. */
const GROUP_READ = 'WHERE group_id = ?';
/** Only read by `countGoneForGood`. */
const MARKER_READ = 'AS item FROM delete_markers';

const entry = (id: string): DeleteTarget => ({
  type: 'entry',
  entry: binEntry(id),
  categoryName: null,
});

const half = (id: string, direction: 'inflow' | 'outflow') =>
  binEntry(id, { transferGroup: 't1', direction, kind: 'transfer' });

const transfer: DeleteTarget = {
  type: 'transfer',
  halves: [half('out', 'outflow'), half('in', 'inflow')],
  fromName: 'Cash',
  toName: 'Cash',
};

async function binned(...targets: readonly DeleteTarget[]) {
  const bundle = buildDeleteBundle(targets, utcMillis(5000), 'g');
  await writeBin(env.database, deleteBundleStatements(bundle));
  return bundle.items;
}

async function deletedCategory() {
  const old = testCategory({ id: 'old' as CategoryId, name: 'old', parentId: null });
  await writeBin(env.database, categorySeed([main('keep'), old]));
  const done = await act(() => env.hooks.current.deleteCategory.mutateAsync({ category: old }));
  if (done.kind !== 'deleted') throw new Error(done.kind);
  return done.groupId;
}

const CASES = [
  ['one Entry', 1, async () => (await binned(entry('e1')), 'g')],
  ['one Transfer', 1, async () => (await binned(transfer), 'g')],
  ['several Entries', 2, async () => (await binned(entry('e1'), entry('e2')), 'g')],
  ['one Category', 1, deletedCategory],
] as const;

const undo = (groupId: string) => act(() => hook.current.mutateAsync(groupId));
const emptyNow = async () => tools.write(await tools.emptied());
const empties = () => env.waits(() => env.hooks.current.empty.mutateAsync());
const gone = (items: number): unknown => expect.objectContaining({ items });
const toldGone = async (groupId: string, items: number) => {
  await vi.waitFor(() => {
    expect(onLate).toHaveBeenCalledExactlyOnceWith({
      kind: 'failed',
      groupId,
      error: gone(items),
    });
  });
  expect(onLate.mock.calls[0]?.[0]).toHaveProperty('error', expect.any(UndoGoneError));
};

describe.each(CASES)('%s taken by Empty now', (_, items, deleted) => {
  it('before the write of the Undo', async () => {
    const groupId = await deleted();
    await empties();
    const failed = expect(undo(groupId)).rejects;
    await failed.toBeInstanceOf(UndoGoneError);
  });

  it('before the write of a kept Undo', async () => {
    const groupId = await deleted();
    await empties();
    await env.waits(() => undo(groupId));
    await tools.flush();
    await toldGone(groupId, items);
  });

  it('before the Undo was pressed', async () => {
    const groupId = await deleted();
    await emptyNow();
    await expect(undo(groupId)).rejects.toEqual(gone(items));
  });
});

describe('not gone for good: the failure of today', () => {
  it('when a part of the group is still in the bin', async () => {
    const [first] = await binned(entry('e1'), entry('e2'));
    if (first === undefined) throw new Error('no item');
    await tools.write(deleteForeverStatements(first, utcMillis(Date.now())));
    await tools.write([{ sql: 'DELETE FROM accounts', params: [] }]);
    await expect(undo('g')).rejects.toBeInstanceOf(AccountGoneUndoError);
  });

  it('when the Delete Markers cannot be read: a refusal stays one', async () => {
    await binned(entry('e1'));
    await tools.write([{ sql: 'DELETE FROM accounts', params: [] }]);
    failReads(env.database.client, MARKER_READ);
    await expect(undo('g')).rejects.toBeInstanceOf(AccountGoneUndoError);
  });

  it('when storage fails while the Entry is in the bin', async () => {
    await binned(entry('e1'));
    await env.waits(() => undo('g'));
    expect(await env.inBin()).toBe(1);
    expect(onLate).not.toHaveBeenCalled();
  });

  it('when an item came back another way before the press', async () => {
    const [first, second] = await binned(entry('e1'), entry('e2'));
    if (first === undefined || second === undefined) throw new Error('no items');
    await tools.write([
      ...restoreStatements(first, utcMillis(Date.now())),
      ...deleteForeverStatements(second, utcMillis(Date.now())),
    ]);
    await expect(undo('g')).rejects.toThrow('Nothing is left to undo.');
  });

  it('when the bin lost it without a Delete Marker, as the expiry purge does', async () => {
    await binned(entry('e1'));
    await tools.write([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await expect(undo('g')).rejects.toThrow('Nothing is left to undo.');
  });
});

/** The next try is 30 s later; handing the tab over cuts that wait short. */
const checkAgain = async () => {
  await vi.waitFor(
    () => {
      expect(onLate).toHaveBeenCalledWith({ kind: 'unchecked' });
    },
    { timeout: 4000 },
  );
  await act(() => env.database.tracker.finish());
  await act(() => new Promise<void>((done) => setTimeout(done, 100)));
};

describe('after `unchecked` was told of a kept Undo', () => {
  it.each([
    ['whether it left the bin', GROUP_READ],
    ['how many are gone', MARKER_READ],
  ])('says nothing more when nothing came back (unread: %s)', async (_, unread) => {
    await binned(entry('e1'));
    await empties();
    await env.waits(() => undo('g'));
    failReads(env.database.client, unread, 3);
    await tools.flush();
    await checkAgain();
    expect(onLate.mock.calls).toEqual([[{ kind: 'unchecked' }]]);
  });

  it('still tells a refusal', async () => {
    const refusal: unknown = expect.any(AccountGoneUndoError);
    await binned(entry('e1'));
    await env.waits(() => undo('g'));
    const works = env.storage.transaction.bind(env.storage);
    env.storage.transaction = async (statements) => {
      env.storage.transaction = works;
      await works([{ sql: 'DELETE FROM accounts', params: [] }]);
      await works(statements);
    };
    // The check after the write reads well; the reads of the next plan fail three times.
    failReads(env.database.client, GROUP_READ, 3, 1);
    await tools.flush();
    await checkAgain();
    expect(onLate.mock.calls).toEqual([
      [{ kind: 'unchecked' }],
      [{ kind: 'failed', groupId: 'g', error: refusal }],
    ]);
  });
});
