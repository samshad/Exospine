import {
  type Account,
  type AccountId,
  type BookId,
  type CategoryId,
  type Entry,
  type EntryId,
  type SavedTitleId,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useDeleteAccount } from '../hooks/use-account-writes';
import { useDeleteBook } from '../hooks/use-book-writes';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import {
  bookSeed,
  categorySeed,
  savedTitleSeed,
  testBook,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';

const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const studio = testBook({ id: 'studio' as BookId });
const visa: Account = testAccount({ id: 'visa' as AccountId, name: 'Visa' });

const open = async () => {
  const database = await openBinDatabase();
  await writeBin(database, [
    ...categorySeed([food]),
    ...bookSeed([studio]),
    accountStatement(visa),
  ]);
  return database;
};

/** Another tab saves `entry` after the delete read the usage, just before its write runs. */
const entrySavedBeforeFirstWrite = (database: Database, entry: Entry) => {
  const write = database.tracker.write.bind(database.tracker);
  vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
    await write(`entry:${entry.id}`, [createEntryStatement(entry)]);
    return write(key, statements);
  });
};

describe('guarded delete hooks', () => {
  it('refuses a Category with the new counts when an Entry is saved before the write', async () => {
    const database = await open();
    entrySavedBeforeFirstWrite(database, testEntry({ id: 'e1' as EntryId, categoryId: food.id }));
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ category: food }));

    expect(res).toMatchObject({ kind: 'refused', refusal: 'in-use', usage: { entries: 1 } });
    expect((await listCategories(database.client)).map((c) => c.id)).toContain(food.id);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('refuses a Book with the new counts when an Entry is saved before the write', async () => {
    const database = await open();
    entrySavedBeforeFirstWrite(database, testEntry({ id: 'e1' as EntryId, bookId: studio.id }));
    const { result } = renderHook(() => useDeleteBook(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ book: studio }));

    expect(res).toMatchObject({ kind: 'refused', refusal: 'in-use', usage: { entries: 1 } });
    expect((await listBooks(database.client)).map((b) => b.id)).toContain(studio.id);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('fails an Account delete as not saved when an Entry is saved before the write', async () => {
    const database = await open();
    entrySavedBeforeFirstWrite(database, testEntry({ id: 'e1' as EntryId, accountId: visa.id }));
    const { result } = renderHook(() => useDeleteAccount(), { wrapper: wrapperFor(database) });

    await expect(
      act(() => result.current.mutateAsync({ account: visa, primaryId: null })),
    ).rejects.toMatchObject({ kind: 'storage' });
    expect((await listAccounts(database.client)).map((a) => a.id)).toContain(visa.id);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('deletes on the second plan when a Saved Title naming the Category is added after the read', async () => {
    const database = await open();
    const write = database.tracker.write.bind(database.tracker);
    vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
      await write(
        'saved-title:t1',
        savedTitleSeed([testSavedTitle({ id: 't1' as SavedTitleId, categoryId: food.id })]),
      );
      return write(key, statements);
    });
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ category: food }));

    expect(res).toMatchObject({ kind: 'deleted' });
    expect((await listCategories(database.client)).map((c) => c.id)).not.toContain(food.id);
    const [item] = await listAllBinItems(database.client);
    expect(item?.payload).toMatchObject({ savedTitles: [{ id: 't1' }] });
  });

  it('writes nothing for a Book another tab already deleted', async () => {
    const database = await open();
    await writeBin(database, [{ sql: 'DELETE FROM books WHERE id = ?', params: [studio.id] }]);
    const write = vi.spyOn(database.tracker, 'write');
    const { result } = renderHook(() => useDeleteBook(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ book: studio }));

    expect(res).toEqual({ kind: 'gone' });
    expect(write).not.toHaveBeenCalled();
  });
});
