import { buildDeleteBundle, type AccountId, type BookId, type EntryId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useAccounts } from '../hooks/use-accounts';
import { useDeleteBook, useUndoDeleteBook } from '../hooks/use-book-writes';
import { useBooks } from '../hooks/use-books';
import { getBookUsage } from '../repositories/book-delete-repository';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { utcMillis } from '@/domain';
import { wrapperFor } from '../testing/query-wrapper';

const book = testBook({ id: 'studio' as BookId });
const account = testAccount({
  id: 'a' as AccountId,
  name: 'A',
  defaultBookId: book.id,
  sortOrder: 0,
});

describe('Book delete hooks', () => {
  it('refuses the Home Book and a Book in use, and writes nothing', async () => {
    const database = await openBinDatabase();
    await writeBin(database, [
      ...bookSeed([book]),
      createEntryStatement(testEntry({ id: 'e1' as EntryId, bookId: book.id })),
    ]);
    const write = vi.spyOn(database.tracker, 'write');
    const { result } = renderHook(() => useDeleteBook(), { wrapper: wrapperFor(database) });

    const used = await act(() => result.current.mutateAsync({ book }));
    expect(used).toMatchObject({ kind: 'refused', refusal: 'in-use', usage: { entries: 1 } });

    const home = await act(() =>
      result.current.mutateAsync({ book: testBook({ id: 'home' as BookId, isDefault: true }) }),
    );
    expect(home).toMatchObject({ kind: 'refused', refusal: 'home-book' });
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a Book that only a Recently Deleted Entry names', async () => {
    const database = await openBinDatabase();
    const entry = testEntry({ id: 'e1' as EntryId, bookId: book.id });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry, categoryName: null }],
      utcMillis(5),
      'g0',
    );
    await writeBin(database, [...bookSeed([book]), ...deleteBundleStatements(bundle)]);
    const { result } = renderHook(() => useDeleteBook(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ book }));

    expect(res).toMatchObject({ kind: 'refused', refusal: 'in-use', usage: { deletedItems: 1 } });
    expect(await listAllBinItems(database.client)).toHaveLength(1);
  });

  it('deletes, clears default Books, refreshes lists and Undo gives them back', async () => {
    const database = await openBinDatabase();
    await writeBin(database, [
      ...bookSeed([book]),
      ...createAccountStatements(account, null, utcMillis(1)),
    ]);
    const write = vi.spyOn(database.tracker, 'write');
    const { result } = renderHook(
      () => ({
        books: useBooks(),
        accounts: useAccounts(),
        del: useDeleteBook(),
        undo: useUndoDeleteBook(),
      }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.books.data).toHaveLength(2);
    });

    const res = await act(() => result.current.del.mutateAsync({ book }));

    if (res.kind !== 'deleted') throw new Error('not deleted');
    expect(res.clearedAccountIds).toEqual(['a']);
    expect(write.mock.calls[0]?.[0]).toBe('book-delete:studio');
    await waitFor(() => {
      expect(result.current.books.data?.map((b) => b.id)).toEqual(['home']);
    });
    await waitFor(() => {
      expect(result.current.accounts.data?.find((x) => x.id === 'a')?.defaultBookId).toBeNull();
    });
    expect(await getBookUsage(database.client, book.id)).toMatchObject({ deletedItems: 1 });

    await act(() =>
      result.current.undo.mutateAsync({
        itemId: res.itemId,
        clearedAccountIds: res.clearedAccountIds,
      }),
    );
    await waitFor(() => {
      expect(result.current.accounts.data?.find((x) => x.id === 'a')?.defaultBookId).toBe('studio');
    });
    expect(result.current.books.data).toHaveLength(2);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });
});
