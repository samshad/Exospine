// The Undo of a Subcategory delete beside a waiting change: nothing lost, and a refusal is told (#738).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { type CategoryId } from '@/domain';

import { type LateUndoGroup, useUndoGroup } from '../hooks/use-undo-group';
import { writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { main, sub, THIRD_LEVEL, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const onLate = vi.fn<(late: LateUndoGroup) => void>();
let undoing: { readonly current: ReturnType<typeof useUndoGroup> };

beforeEach(() => {
  onLate.mockReset();
  undoing = renderHook(() => useUndoGroup(onLate), { wrapper: wrapperFor(env.database) }).result;
});

/** Deletes "sub" of "a" as the screen does; the group id is what the toast's Undo takes. */
async function deleteSub() {
  await writeBin(env.database, categorySeed([main('a'), main('b'), sub]));
  const done = await act(() => env.hooks.current.deleteCategory.mutateAsync({ category: sub }));
  if (done.kind !== 'deleted') throw new Error(done.kind);
  return done.groupId;
}

const undo = (groupId: string) => act(() => undoing.current.mutateAsync(groupId));

/** `waiting` and then the Undo are pressed while storage refuses; both are saved after it. */
async function undoBeside(groupId: string, waiting: () => Promise<unknown>) {
  const works = env.storage.transaction.bind(env.storage);
  env.storage.transaction = () => Promise.reject(new Error('disk full'));
  await act(() => expect(waiting()).rejects.toThrow('Not saved yet'));
  await act(() => expect(undo(groupId)).rejects.toThrow('Not saved yet'));
  env.storage.transaction = works;
  await act(() => env.database.tracker.flush());
}

const merge = () => env.hooks.current.merge.mutateAsync({ source: main('a'), target: main('b') });
const under = (parent: string) =>
  env.count(`categories WHERE id = 'sub' AND parent_id = '${parent}'`);
const failed = () => expect.objectContaining({ kind: 'failed' }) as unknown;

it('comes back under the top main when the merge of its main waits', async () => {
  const groupId = await deleteSub();
  await undoBeside(groupId, merge);
  await vi.waitFor(async () => {
    expect(await under('b')).toBe(1);
  });
  expect(await env.count(THIRD_LEVEL)).toBe(0);
  expect(await env.inBin()).toBe(0);
  expect(onLate).not.toHaveBeenCalled();
});

it('comes back under its main, whose waiting move is told as not saved', async () => {
  const groupId = await deleteSub();
  await undoBeside(groupId, env.moveMainUnderB);
  await env.moveNotSaved();
  expect(await env.inBin()).toBe(0);
  expect(onLate).not.toHaveBeenCalled();
});

it('comes back under the merge target for a press that somebody waits on', async () => {
  const groupId = await deleteSub();
  await env.waits(merge);
  await undo(groupId);
  expect(await under('b')).toBe(1);
  expect(await env.inBin()).toBe(0);
});

it('stays, and says so late, when a Category of the same name waited', async () => {
  const groupId = await deleteSub();
  const twin = testCategory({ id: 'twin' as CategoryId, name: 'sub', parentId: main('a').id });
  await undoBeside(groupId, () => env.hooks.current.category.mutateAsync(twin));
  await vi.waitFor(() => {
    expect(onLate).toHaveBeenCalledExactlyOnceWith(failed());
  });
  expect(await env.count("categories WHERE name = 'sub'")).toBe(1);
  expect(await env.inBin()).toBe(1);
});

it('stays, and says so late, when five plans are used up', async () => {
  const groupId = await deleteSub();
  const works = env.storage.transaction.bind(env.storage);
  let plans = 0;
  env.storage.transaction = () => Promise.reject(new Error('disk full'));
  await act(() => expect(undo(groupId)).rejects.toThrow('Not saved yet'));
  env.storage.transaction = async (sent) => {
    plans += 1;
    const name = `other-${String(plans)}`;
    const other = testCategory({ id: name as CategoryId, name, parentId: null });
    await works(categorySeed([other]));
    return works(sent);
  };
  await act(() => env.database.tracker.flush());
  await vi.waitFor(() => {
    expect(onLate).toHaveBeenCalledExactlyOnceWith(failed());
  });
  expect(plans).toBe(5);
  expect(await env.count("categories WHERE id = 'sub'")).toBe(0);
  expect(await env.inBin()).toBe(1);
});

it('lands in one plan with nothing waiting', async () => {
  const groupId = await deleteSub();
  const write = vi.spyOn(env.database.tracker, 'write');
  await undo(groupId);
  expect(write).toHaveBeenCalledOnce();
  expect(await under('a')).toBe(1);
  expect(await env.inBin()).toBe(0);
});
