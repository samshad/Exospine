// Many kept Undos and Restores of Subcategories: each that lands changes the Categories that the
// others were planned from, so they take turns and all come back (#738).
import { act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { CategoryId } from '@/domain';

import { writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const subs = Array.from({ length: 8 }, (_, at) => {
  const id = `s${String(at)}` as CategoryId;
  return testCategory({ id, name: id, parentId: main('a').id });
});

it.each([
  ['Undos', () => true],
  ['Restores', () => false],
  ['Undos and Restores together', (at: number) => at % 2 === 0],
])('eight kept %s all land', async (_name, isUndo) => {
  await writeBin(env.database, categorySeed([main('a'), ...subs]));
  const groups: string[] = [];
  for (const category of subs) {
    const done = await act(() => env.hooks.current.deleteCategory.mutateAsync({ category }));
    if (done.kind === 'deleted') groups.push(done.groupId);
  }
  expect(groups).toHaveLength(8);

  const works = env.storage.transaction.bind(env.storage);
  env.storage.transaction = () => Promise.reject(new Error('disk full'));
  for (const [at, group] of groups.entries()) {
    const { undo, restore } = env.hooks.current;
    const press = (): Promise<unknown> =>
      isUndo(at)
        ? undo.mutateAsync(group)
        : restore.mutateAsync({ itemId: `${group}:s${String(at)}` });
    await act(() => expect(press()).rejects.toThrow('Not saved yet'));
  }
  env.storage.transaction = works;
  await act(() => env.database.tracker.flush());

  await vi.waitFor(async () => {
    expect(await env.count("categories WHERE parent_id = 'a'")).toBe(8);
  });
  expect(await env.inBin()).toBe(0);
});
