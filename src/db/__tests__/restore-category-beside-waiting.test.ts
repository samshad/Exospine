// A Subcategory beside a waiting change of its main Category: it lands or stays, never lost (#738).
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { type CategoryId } from '@/domain';

import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();

const under = (parent: string, kind = 'expense') =>
  env.count(`categories WHERE id = 'sub' AND parent_id = '${parent}' AND kind = '${kind}'`);

it('comes back under the merge target when the merge of its main waits', async () => {
  const item = await env.subInBin();
  await env.waits(() =>
    env.hooks.current.merge.mutateAsync({ source: main('a'), target: main('b') }),
  );
  expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
  expect(await under('b')).toBe(1);
  expect(await env.inBin()).toBe(0);
});

it('comes back under its main, whose waiting move to become a Subcategory is told as not saved', async () => {
  const item = await env.subInBin();
  await env.waits(env.moveMainUnderB);
  expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
  await env.moveNotSaved();
});

it('takes the new Kind of its main when the Kind switch of the main waits', async () => {
  const item = await env.subInBin();
  await env.waits(() =>
    env.hooks.current.editCategory.mutateAsync({
      category: { ...main('a'), kind: 'income' },
      switchesKind: true,
      subcategoryOrder: null,
      move: null,
    }),
  );
  expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
  expect(await under('a', 'income')).toBe(1);
});

it('takes the new Kind of its main when the Kind switch and the Restore both wait', async () => {
  const item = await env.subInBin();
  await env.waits(() =>
    env.hooks.current.editCategory.mutateAsync({
      category: { ...main('a'), kind: 'income' },
      switchesKind: true,
      subcategoryOrder: null,
      move: null,
    }),
  );
  await env.waits(() => env.hooks.current.restore.mutateAsync({ itemId: item.id }));
  await act(async () => {
    await env.database.tracker.flush();
    await env.database.tracker.settle(5000);
  });
  expect(env.database.tracker.getState().unsavedCount).toBe(0);
  expect(await env.count("categories WHERE id = 'a' AND kind = 'income'")).toBe(1);
  expect(await under('a', 'income')).toBe(1);
  expect(await env.inBin()).toBe(0);
});

it('is refused and stays when the delete of its main waits', async () => {
  const item = await env.subInBin();
  await env.waits(() => env.hooks.current.deleteCategory.mutateAsync({ category: main('a') }));
  expect(await env.restore(item)).toMatchObject({ kind: 'refused' });
  expect(await env.count("categories WHERE id = 'sub'")).toBe(0);
  // The Subcategory and its main.
  expect(await env.inBin()).toBe(2);
});

it('stays in Recently Deleted, with the failure told, when five plans are used up', async () => {
  const item = await env.subInBin();
  const works = env.storage.transaction.bind(env.storage);
  let plans = 0;
  env.storage.transaction = async (sent) => {
    plans += 1;
    const other = testCategory({
      id: `other-${String(plans)}` as CategoryId,
      name: `Other ${String(plans)}`,
      parentId: null,
    });
    await works(categorySeed([other]));
    return works(sent);
  };
  await expect(env.restore(item)).rejects.toThrow('The Restore was not written.');
  expect(plans).toBe(5);
  expect(await env.count("categories WHERE id = 'sub'")).toBe(0);
  expect(await env.inBin()).toBe(1);
});
