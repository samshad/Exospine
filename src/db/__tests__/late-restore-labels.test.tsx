import { type BookId, buildDeleteBundle, type CategoryId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useDeleteBook } from '../hooks/use-book-writes';
import { useMergeCategory } from '../hooks/use-category-merge';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { createBookStatement } from '../repositories/books-repository';
import { createCategoryStatement } from '../repositories/categories-repository';
import { binEntry, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testBook, testCategory } from '../testing/catalog-fixtures';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const pets = testCategory({ id: 'cat-pets' as CategoryId, name: 'Pets' });
const animals = testCategory({ id: 'cat-animals' as CategoryId, name: 'Animals' });
const shop = testBook({ id: 'book-shop' as BookId, name: 'Shop' });

/** An Entry in the Category "Pets" and the Book "Shop" is in Recently Deleted. */
async function open() {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const now = utcMillis(3000);
  const entry = binEntry('e1', { categoryId: pets.id, bookId: shop.id });
  await writeBin(database, [
    createCategoryStatement(pets, now),
    createCategoryStatement(animals, now),
    createBookStatement(shop, now),
  ]);
  await writeBin(database, [createEntryStatement(entry)]);
  const target = { type: 'entry' as const, entry, categoryName: null };
  await writeBin(database, deleteBundleStatements(buildDeleteBundle([target], now, 'g')));
  const { result } = renderHook(
    () => ({
      deleteCategory: useDeleteCategory(),
      merge: useMergeCategory(),
      deleteBook: useDeleteBook(),
      restore: useRestoreItem(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const [item] = await storage.query<{ id: string }>('SELECT id FROM recently_deleted');
  return {
    hooks: result.current,
    /** Storage refuses `press` and then the Restore, so both are kept; then they are written in order. */
    keptThenRestore: async (press: () => Promise<unknown>) => {
      const works = storage.transaction.bind(storage);
      storage.transaction = () => Promise.reject(new Error('disk full'));
      await expect(act(press)).rejects.toThrow('Not saved yet');
      await expect(
        act(() => result.current.restore.mutateAsync({ itemId: item?.id ?? '' })),
      ).rejects.toThrow('Not saved yet');
      storage.transaction = works;
      await act(() => database.tracker.flush());
    },
    live: () => storage.query("SELECT category_id FROM entries WHERE id = 'e1'"),
    categories: () =>
      storage.query("SELECT id FROM categories WHERE id IN ('cat-pets', 'cat-animals')"),
  };
}

it('a kept Restore follows a kept merge of its Category that was written first', async () => {
  const app = await open();
  await app.keptThenRestore(() => app.hooks.merge.mutateAsync({ source: pets, target: animals }));
  expect(await app.categories()).toEqual([{ id: 'cat-animals' }]);
  expect(await app.live()).toEqual([{ category_id: 'cat-animals' }]);
});

it('a Category and a Book cannot be deleted while an Entry in Recently Deleted uses them', async () => {
  const app = await open();
  const { deleteCategory, deleteBook } = app.hooks;
  const used = { kind: 'refused', refusal: 'in-use' };
  await expect(act(() => deleteCategory.mutateAsync({ category: pets }))).resolves.toMatchObject(
    used,
  );
  await expect(act(() => deleteBook.mutateAsync({ book: shop }))).resolves.toMatchObject(used);
});
