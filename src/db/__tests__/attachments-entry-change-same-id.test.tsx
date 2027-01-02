/** Close Account, Account Merge and bulk edits keep the Entry, so its receipt stays (plan §2). */
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCloseAccount, useUndoCloseAccount } from '../hooks/use-account-writes';
import { useMergeAccounts } from '../hooks/use-account-merge';
import { useBulkEdit } from '../hooks/use-bulk-edit-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { moneyOf, namesOn, openWith, receiptOn, watchRows } from './attachments-entry-change-setup';
import { attachmentRows } from './helpers/attachments';

const FROM = testAccount({ id: 'from' as AccountId, name: 'Visa' });
const TO = testAccount({ id: 'to' as AccountId, name: 'Chequing' });

/** `e1` on `Visa`, 12.00 on 12 Dec 2026, with one receipt. */
async function open(over: Partial<Entry> = {}) {
  const row = testEntry({ id: 'e1' as EntryId, accountId: FROM.id, categoryId: null, ...over });
  const { database, client } = await openWith([
    ...[FROM, TO].map(accountStatement),
    createEntryStatement(row),
    receiptOn('e1'),
  ]);
  return {
    database,
    row,
    client,
    wrapper: wrapperFor(database),
    unchanged: await watchRows(client),
  };
}

describe('closing an Account that stops a Scheduled Entry', () => {
  it('keeps the receipt stored, and it is listed again with the Entry after Undo', async () => {
    const due = '2027-01-05' as CivilDate;
    const { client, row, wrapper, unchanged } = await open({
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: due,
      occurredOn: due,
    });
    const close = renderHook(() => useCloseAccount(), { wrapper }).result;
    const undo = renderHook(() => useUndoCloseAccount(), { wrapper }).result;
    const plan = { moves: [], stops: [[row]] };

    const closed = await act(() =>
      close.current.mutateAsync({ account: FROM, primaryId: null, plan, viewedBookId: null }),
    );

    expect(await moneyOf(client, 'e1')).toBeNull();
    await unchanged();

    await act(() =>
      undo.current.mutateAsync({
        accountId: FROM.id,
        previousPrimary: closed.previousPrimary,
        plan,
        groupId: closed.groupId,
        before: closed.before,
      }),
    );

    expect(await moneyOf(client, 'e1')).toEqual([1200, '2027-01-05', 'from']);
    expect(await namesOn(client, 'e1')).toEqual(['receipt.jpg']);
    await unchanged();
  });
});

describe('Account Merge', () => {
  const merge = async (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) => {
    const hook = renderHook(() => useMergeAccounts(), { wrapper }).result;
    await act(() => hook.current.mutateAsync({ source: FROM, target: TO }));
  };

  it('moves the Entry to the other Account with its receipt', async () => {
    const { client, wrapper, unchanged } = await open();

    await merge(wrapper);

    expect(await moneyOf(client, 'e1')).toEqual([1200, '2026-12-12', 'to']);
    expect(await namesOn(client, 'e1')).toEqual(['receipt.jpg']);
    await unchanged();
  });

  it('that deletes a Transfer between the two keeps its rows, and no Entry shows them', async () => {
    const [out, into] = testTransfer('tg', FROM.id, TO.id);
    const { database, client } = await openWith([
      ...[FROM, TO].map(accountStatement),
      ...[out, into].map(createEntryStatement),
      createEntryStatement(testEntry({ id: 'e1' as EntryId, accountId: FROM.id })),
      receiptOn('e1'),
      receiptOn('tg-out', 'at-out', 'out.jpg'),
      receiptOn('tg-in', 'at-in', 'in.jpg'),
    ]);
    expect(await namesOn(client, 'tg-out', 'tg')).toEqual(['in.jpg', 'out.jpg']);
    const unchanged = await watchRows(client);

    await merge(wrapperFor(database));

    expect(await moneyOf(client, 'tg-out')).toBeNull();
    expect(await moneyOf(client, 'tg-in')).toBeNull();
    await unchanged();
    expect((await attachmentRows(client)).map((row) => row.id)).toEqual([
      'at-in',
      'at-other',
      'at-out',
      'at1',
    ]);
    const left = await client.query<{ id: string }>('SELECT id FROM entries ORDER BY id');
    expect(left.map((row) => row.id)).toEqual(['e1', 'other']);
    expect(await namesOn(client, 'e1')).toEqual(['receipt.jpg']);
    expect(await moneyOf(client, 'e1')).toEqual([1200, '2026-12-12', 'to']);
    expect(await moneyOf(client, 'other')).toEqual([777, '2026-11-03', DEFAULT_ACCOUNT_ID]);
  });
});

describe('a bulk edit', () => {
  const edit = async (app: Awaited<ReturnType<typeof open>>) => {
    const hook = renderHook(() => useBulkEdit(), { wrapper: app.wrapper }).result;
    return { hook, rows: await getSelectionRows(app.client, ['e1']) };
  };

  it('of the Account keeps the receipt', async () => {
    const app = await open();
    const { hook, rows } = await edit(app);

    await act(() =>
      hook.current.mutateAsync({
        rows,
        pick: { action: 'account', accountId: TO.id, viewedBookId: null },
      }),
    );

    expect(await moneyOf(app.client, 'e1')).toEqual([1200, '2026-12-12', 'to']);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    await app.unchanged();
  });

  it('of the Book keeps the receipt', async () => {
    const app = await open();
    await app.database.tracker.write(
      'entry:book',
      bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
    );
    const { hook, rows } = await edit(app);

    await act(() =>
      hook.current.mutateAsync({ rows, pick: { action: 'book', bookId: 'shop' as BookId } }),
    );

    const [stored] = await app.client.query<{ book_id: string }>(
      "SELECT book_id FROM entries WHERE id = 'e1'",
    );
    expect(stored?.book_id).toBe('shop');
    expect(await moneyOf(app.client, 'e1')).toEqual([1200, '2026-12-12', 'from']);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    await app.unchanged();
  });

  it('of the Category keeps the receipt', async () => {
    const app = await open();
    await app.database.tracker.write('entry:category', [
      ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
      ...categorySeed([testCategory({ id: 'food' as CategoryId, name: 'Food' })]),
    ]);
    const { hook, rows } = await edit(app);

    await act(() =>
      hook.current.mutateAsync({
        rows,
        pick: {
          action: 'category',
          categoryId: 'food' as CategoryId,
          subcategoryId: null,
          pickedKind: 'expense',
        },
      }),
    );

    const [stored] = await app.client.query<{ category_id: string }>(
      "SELECT category_id FROM entries WHERE id = 'e1'",
    );
    expect(stored?.category_id).toBe('food');
    expect(await moneyOf(app.client, 'e1')).toEqual([1200, '2026-12-12', 'from']);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    await app.unchanged();
  });
});
