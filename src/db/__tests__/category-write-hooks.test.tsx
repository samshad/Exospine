import { type Category, type CategoryId, planLevelMove } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useCreateCategory } from '../hooks/use-category-writes';
import { useSaveCategory } from '../hooks/use-save-category';
import { listCategories } from '../repositories/categories-repository';
import { type Database, startDatabase } from '../startup/start-database';
import { testCategory } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

const cid = (id: string) => id as CategoryId;
const cat = (id: string, over: Partial<Category> = {}) =>
  testCategory({ id: cid(id), name: id, ...over });

describe('useSaveCategory', () => {
  it('gives a level move its own save key, so a later edit cannot replace it', async () => {
    const database = await openDatabase();
    const write = vi.spyOn(database.tracker, 'write');
    const wrapper = wrapperFor(database);
    const { result } = renderHook(
      () => ({ create: useCreateCategory(), save: useSaveCategory() }),
      {
        wrapper,
      },
    );
    for (const category of [cat('food'), cat('drinks'), cat('coffee', { parentId: cid('food') })]) {
      await act(() => result.current.create.mutateAsync(category));
    }
    const moved = planLevelMove(
      { categoryId: cid('coffee'), parentId: cid('drinks') },
      await listCategories(database.client),
    );
    if (!moved.ok) throw new Error(moved.error);
    write.mockClear();

    await act(() =>
      result.current.save.mutateAsync({
        category: moved.value.category,
        switchesKind: false,
        subcategoryOrder: null,
        move: moved.value,
      }),
    );
    await act(() =>
      result.current.save.mutateAsync({
        category: { ...moved.value.category, name: 'Espresso' },
        switchesKind: false,
        subcategoryOrder: null,
        move: null,
      }),
    );

    const [moveKey, editKey] = write.mock.calls.map(([key]) => key);
    expect(moveKey).toMatch(/^category-kind:/);
    expect(editKey).toBe('category:coffee');
    const coffee = (await listCategories(database.client)).find((c) => c.id === 'coffee');
    expect(coffee).toMatchObject({ parentId: 'drinks', name: 'Espresso' });
  });
});
