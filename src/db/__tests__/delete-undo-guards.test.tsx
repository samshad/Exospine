import { type AccountId, type BookId, type CategoryId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteBook, useUndoDeleteBook } from '../hooks/use-book-writes';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { useUndoGroup } from '../hooks/use-delete-writes';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { createBookStatement } from '../repositories/books-repository';
import { createCategoryStatement } from '../repositories/categories-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import type { Database } from '../startup/start-database';
import { testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';

const cid = (id: string) => id as CategoryId;
const food = testCategory({ id: cid('food'), name: 'Food' });
const snacks = testCategory({ id: cid('snacks'), name: 'Snacks', parentId: cid('food') });
const studio = testBook({ id: 'studio' as BookId, name: 'Studio' });

async function deleteCategory(database: Database, ...categories: (typeof food)[]) {
  const { result } = renderHook(() => ({ del: useDeleteCategory(), undo: useUndoGroup() }), {
    wrapper: wrapperFor(database),
  });
  const groups: string[] = [];
  for (const category of categories) {
    const res = await act(() => result.current.del.mutateAsync({ category }));
    if (res.kind !== 'deleted') throw new Error('not deleted');
    groups.push(res.groupId);
  }
  return { groups, undo: result.current.undo };
}

describe('Undo of a Category or Book delete is checked like a restore', () => {
  it('refuses to bring back a Subcategory whose main Category was deleted since', async () => {
    const database = await openBinDatabase();
    await writeBin(database, categorySeed([food, snacks]));
    const { groups, undo } = await deleteCategory(database, snacks, food);

    await expect(act(() => undo.mutateAsync(groups[0] ?? ''))).rejects.toBeDefined();

    const ids = async () => (await listCategories(database.client)).map((c) => c.id);
    expect(await ids()).not.toContain('snacks');
    expect(await ids()).not.toContain('food');
    expect(await listAllBinItems(database.client)).toHaveLength(2);
  });

  it('refuses to bring back a Category when a live one took its name inside the Undo window', async () => {
    const database = await openBinDatabase();
    await writeBin(database, categorySeed([food]));
    const { groups, undo } = await deleteCategory(database, food);
    await writeBin(database, [
      createCategoryStatement({ ...food, id: cid('food-2') }, utcMillis(5)),
    ]);

    await expect(act(() => undo.mutateAsync(groups[0] ?? ''))).rejects.toBeDefined();

    const ids = (await listCategories(database.client)).map((c) => c.id);
    expect(ids).toContain('food-2');
    expect(ids).not.toContain('food');
    expect(await listAllBinItems(database.client)).toHaveLength(1);
  });

  it('refuses to bring back a Book when a live one took its name, and gives no default back', async () => {
    const database = await openBinDatabase();
    const account = testAccount({
      id: 'a' as AccountId,
      name: 'A',
      defaultBookId: studio.id,
      sortOrder: 0,
    });
    await writeBin(database, [
      ...bookSeed([studio]),
      ...createAccountStatements(account, null, utcMillis(1)),
    ]);
    const { result } = renderHook(() => ({ del: useDeleteBook(), undo: useUndoDeleteBook() }), {
      wrapper: wrapperFor(database),
    });
    const res = await act(() => result.current.del.mutateAsync({ book: studio }));
    if (res.kind !== 'deleted') throw new Error('not deleted');
    await writeBin(database, [
      createBookStatement({ ...studio, id: 'studio-2' as BookId }, utcMillis(5)),
    ]);

    await expect(
      act(() =>
        result.current.undo.mutateAsync({
          itemId: res.itemId,
          clearedAccountIds: res.clearedAccountIds,
        }),
      ),
    ).rejects.toBeDefined();

    expect((await listBooks(database.client)).map((b) => b.id)).not.toContain('studio');
    expect(
      (await listAccounts(database.client)).find((a) => a.id === 'a')?.defaultBookId,
    ).toBeNull();
    expect(await listAllBinItems(database.client)).toHaveLength(1);
  });
});

describe('delete markers beat a fast-clock edit', () => {
  it('stamps Category and Book markers max(now, updated_at + 1)', async () => {
    const database = await openBinDatabase();
    const far = Date.now() + 10_000_000;
    await writeBin(database, [
      ...categorySeed([food]),
      ...bookSeed([studio]),
      { sql: 'UPDATE categories SET updated_at = ? WHERE id = ?', params: [far, 'food'] },
      { sql: 'UPDATE books SET updated_at = ? WHERE id = ?', params: [far, 'studio'] },
    ]);
    const { result } = renderHook(() => ({ cat: useDeleteCategory(), book: useDeleteBook() }), {
      wrapper: wrapperFor(database),
    });
    await act(() => result.current.cat.mutateAsync({ category: food }));
    await act(() => result.current.book.mutateAsync({ book: studio }));

    const rows = await database.client.query<{ row_id: string; deleted_at: number }>(
      `SELECT row_id, deleted_at FROM delete_markers
        WHERE table_name IN ('categories', 'books') ORDER BY row_id`,
    );
    expect(rows).toEqual([
      { row_id: 'food', deleted_at: far + 1 },
      { row_id: 'studio', deleted_at: far + 1 },
    ]);
  });
});
