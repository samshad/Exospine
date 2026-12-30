import type { Account, BookId, CurrencyCode } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useArchiveBook, useCreateBook, useUndoArchiveBook } from '../hooks/use-book-writes';
import { useAccounts } from '../hooks/use-accounts';
import { useBooks } from '../hooks/use-books';
import { useCreateAccount } from '../hooks/use-account-writes';
import { startDatabase } from '../startup/start-database';
import { testBook } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

describe('Book write hooks', () => {
  it('archive returns the cleared Accounts and refreshes Books and Accounts; Undo restores', async () => {
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: createMemoryClient,
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    const { database } = started;
    const account: Account = {
      id: 'a' as Account['id'],
      name: 'A',
      type: 'checking',
      last4: null,
      currency: 'CAD' as CurrencyCode,
      defaultBookId: 'book-1' as BookId,
      colour: null,
      sortOrder: 0,
      isDefault: false,
      isClosed: false,
    };
    const wrapper = wrapperFor(database);
    const { result } = renderHook(
      () => ({
        books: useBooks(),
        accounts: useAccounts(),
        createAccount: useCreateAccount(),
        create: useCreateBook(),
        archive: useArchiveBook(),
        undo: useUndoArchiveBook(),
      }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.accounts.data).toBeDefined();
    });

    await act(() => result.current.createAccount.mutateAsync({ account, starting: null }));
    await act(() => result.current.create.mutateAsync(testBook()));
    await waitFor(() => {
      expect(result.current.books.data?.map((b) => b.id)).toContain('book-1');
    });

    let archived: { clearedAccountIds: readonly string[] } | undefined;
    await act(async () => {
      archived = await result.current.archive.mutateAsync({
        book: testBook(),
        accounts: [account],
      });
    });
    expect(archived?.clearedAccountIds).toEqual(['a']);
    await waitFor(() => {
      expect(result.current.accounts.data?.find((x) => x.id === 'a')?.defaultBookId).toBeNull();
    });

    await act(() =>
      result.current.undo.mutateAsync({
        bookId: 'book-1' as BookId,
        clearedAccountIds: ['a' as Account['id']],
      }),
    );
    await waitFor(() => {
      expect(result.current.accounts.data?.find((x) => x.id === 'a')?.defaultBookId).toBe('book-1');
    });
    expect(result.current.books.data?.find((b) => b.id === 'book-1')?.isArchived).toBe(false);
  });
});
