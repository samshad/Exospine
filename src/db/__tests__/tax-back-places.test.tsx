/** A tax payment while its Account or Book is deleted, closed or merged (#706). */
import { EMPTY_CLOSE_PLAN, type Entry } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCloseAccount } from '../hooks/use-account-close';
import { useMergeAccounts } from '../hooks/use-account-merge';
import { useDeleteAccount } from '../hooks/use-account-writes';
import { useDeleteBook } from '../hooks/use-book-writes';
import { useDeleteEntry } from '../hooks/use-delete-writes';
import { listAccounts } from '../repositories/accounts-repository';
import { purgeAccountBinStatements } from '../repositories/account-delete-repository';
import { listBooks } from '../repositories/books-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { writeBin } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { BANK, columns, openTax, paid, pay, payment, SPARE, stored } from './tax-back-setup';
import { business, STUDIO } from './tax-gap-setup';

/** The payment alone, or an ordinary expense on the same Account and Book in its place. */
const ROWS = ['tax payment', 'expense'] as const;
const EXPENSE: Entry = {
  ...business('expense', '2026-04-15', 'expense', 12000),
  accountId: BANK,
  categoryId: null,
};

async function withRow(row: (typeof ROWS)[number]) {
  const { database } = await openTax();
  const entry = row === 'expense' ? EXPENSE : payment();
  if (row === 'expense') await writeBin(database, [createEntryStatement(entry)]);
  else await pay(database, entry);
  const accounts = await listAccounts(database.client);
  const account = (id: string) => {
    const found = accounts.find((a) => a.id === id);
    if (!found) throw new Error('no account');
    return found;
  };
  const book = (await listBooks(database.client)).find((b) => b.id === STUDIO);
  if (!book) throw new Error('no book');
  const { result } = renderHook(
    () => ({
      close: useCloseAccount(),
      removeAccount: useDeleteAccount(),
      merge: useMergeAccounts(),
      removeBook: useDeleteBook(),
      removeEntry: useDeleteEntry(),
    }),
    { wrapper: wrapperFor(database) },
  );
  return { database, entry, account, book, result };
}

describe.each(ROWS)('the Account and Book of a %s', (row) => {
  it('closing the Account leaves the row on it, unchanged', async () => {
    const { database, entry, account, result } = await withRow(row);
    const before = await columns(database, entry.id);
    await act(() =>
      result.current.close.mutateAsync({
        account: account(BANK),
        primaryId: null,
        plan: EMPTY_CLOSE_PLAN,
        viewedBookId: null,
      }),
    );
    expect(await columns(database, entry.id)).toEqual(before);
    expect(await getEntry(database.client, entry.id)).toEqual(entry);
  });

  it('merging the Account moves the row and nothing else of it', async () => {
    const { database, entry, account, result } = await withRow(row);
    const before = await columns(database, entry.id);
    await act(() =>
      result.current.merge.mutateAsync({
        source: account(BANK),
        target: account(SPARE),
      }),
    );
    expect(await columns(database, entry.id)).toEqual({ ...before, account_id: SPARE });
    expect((await getEntry(database.client, entry.id))?.accountId).toBe(SPARE);
  });

  it('keeps the Account and the Book from being deleted', async () => {
    const { database, entry, account, book, result } = await withRow(row);
    await expect(
      act(() =>
        result.current.removeAccount.mutateAsync({ account: account(BANK), primaryId: null }),
      ),
    ).rejects.toThrow('in use');
    const answer = await act(() => result.current.removeBook.mutateAsync({ book }));
    expect(answer).toMatchObject({ kind: 'refused' });
    expect(await getEntry(database.client, entry.id)).toEqual(entry);
  });

  it('goes for good when the deleted rows of the Account are deleted for good', async () => {
    const { database, entry, result } = await withRow(row);
    await act(() => result.current.removeEntry.mutateAsync({ entry, categoryName: null }));
    const items = await listAllBinItems(database.client);
    await writeBin(database, purgeAccountBinStatements(BANK, items, entry.updatedAt));
    expect(await listAllBinItems(database.client)).toEqual([]);
    expect(await getEntry(database.client, entry.id)).toBeNull();
  });
});

describe('a tax payment on a closed Account', () => {
  it('still counts as paid for its filing', async () => {
    const { database, account, result } = await withRow('tax payment');
    await act(() =>
      result.current.close.mutateAsync({
        account: account(BANK),
        primaryId: null,
        plan: EMPTY_CLOSE_PLAN,
        viewedBookId: null,
      }),
    );
    expect(await stored(database)).toEqual(payment());
    expect(await paid(database)).toEqual([{ currency: 'CAD', paid: 12000 }]);
  });
});
