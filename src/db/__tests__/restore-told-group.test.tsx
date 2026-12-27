// Restore all and the Undo of a delete count only what came back (#738).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { buildDeleteBundle, type CategoryId, utcMillis } from '@/domain';

import { type RestoreGroupResult, useRestoreGroup } from '../hooks/use-restore-writes';
import type { LateRestore } from '../hooks/use-restore-writes';
import { type LateUndoGroup, useUndoGroup } from '../hooks/use-undo-group';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { meanwhileTools } from './restore-told-setup';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const tools = meanwhileTools(env);
const onLateGroup = vi.fn<(late: LateRestore<string, RestoreGroupResult>) => void>();
const onLateUndo = vi.fn<(late: LateUndoGroup) => void>();
let hooks: {
  readonly current: {
    group: ReturnType<typeof useRestoreGroup>;
    undo: ReturnType<typeof useUndoGroup>;
  };
};

beforeEach(() => {
  onLateGroup.mockReset();
  onLateUndo.mockReset();
  hooks = renderHook(
    () => ({ group: useRestoreGroup(onLateGroup), undo: useUndoGroup(onLateUndo) }),
    { wrapper: wrapperFor(env.database) },
  ).result;
});

async function twoEntries() {
  const bundle = buildDeleteBundle(
    ['e1', 'e2'].map((id) => ({ type: 'entry', entry: binEntry(id), categoryName: null }) as const),
    utcMillis(5000),
    'g',
  );
  await writeBin(env.database, deleteBundleStatements(bundle));
  const [first, second] = bundle.items;
  if (first === undefined || second === undefined) throw new Error('no items');
  return [first, second] as const;
}

async function deleteOld() {
  const old = testCategory({ id: 'old' as CategoryId, name: 'old', parentId: null });
  await writeBin(env.database, categorySeed([main('keep'), old]));
  const done = await act(() => env.hooks.current.deleteCategory.mutateAsync({ category: old }));
  if (done.kind !== 'deleted') throw new Error(done.kind);
  return done.groupId;
}

const restoreAll = () => act(() => hooks.current.group.mutateAsync('g'));
const undo = (groupId: string) => act(() => hooks.current.undo.mutateAsync(groupId));
const late = (result: RestoreGroupResult): unknown =>
  expect.objectContaining({ kind: 'settled', result });

it('Restore all counts nothing when Empty now took everything first', async () => {
  await twoEntries();
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  expect(await restoreAll()).toEqual({ restored: 0, kept: 0 });
});

it('a kept Restore all is told late that nothing came back', async () => {
  await twoEntries();
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  await env.waits(() => restoreAll());
  await tools.flush();
  expect(onLateGroup).toHaveBeenCalledExactlyOnceWith(late({ restored: 0, kept: 0 }));
});

it('counts each item by itself: one restored elsewhere, one dropped for good', async () => {
  const [first, second] = await twoEntries();
  await env.waits(() => restoreAll());
  await tools.write([
    ...restoreStatements(first, utcMillis(Date.now() + 1000)),
    ...deleteForeverStatements(second, utcMillis(Date.now() + 1000)),
  ]);
  await tools.flush();
  expect(onLateGroup).toHaveBeenCalledExactlyOnceWith(late({ restored: 1, kept: 0 }));
});

it('the Undo of a Category delete is not told as done when Empty now took it first', async () => {
  const groupId = await deleteOld();
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  await expect(undo(groupId)).rejects.toThrow('The Undo was not written.');
});

it('nor is a kept one, which is told late that it failed', async () => {
  const groupId = await deleteOld();
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  await env.waits(() => undo(groupId));
  await tools.flush();
  await vi.waitFor(() => {
    expect(onLateUndo).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'failed', groupId }),
    );
  });
});

it('an Undo that landed, then lost its Transfer to an Account merge, is done', async () => {
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry: binEntry('e1'), categoryName: null }],
    utcMillis(5000),
    'g',
  );
  await writeBin(env.database, deleteBundleStatements(bundle));
  const [item] = bundle.items;
  if (item === undefined) throw new Error('no item');
  tools.onceOut(item, (works) =>
    works([{ sql: "DELETE FROM entries WHERE id = 'e1'", params: [] }]),
  );
  await expect(undo('g')).resolves.toBeDefined();
});
