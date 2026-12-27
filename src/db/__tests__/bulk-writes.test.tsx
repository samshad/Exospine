import {
  type AccountId,
  type BookId,
  type CategoryId,
  type Entry,
  HOME_BOOK_ID,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useBulkCopy, useUndoBulkCopy } from '../hooks/use-bulk-copy-writes';
import { useBulkEdit, useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import { useUndoGroup } from '../hooks/use-delete-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getGroupItems } from '../repositories/recently-deleted-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { type Database, startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';

async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

const entry = (id: string, overrides: Partial<Entry> = {}): Entry =>
  testEntry({ id: id as Entry['id'], updatedAt: utcMillis(2000), ...overrides });

const OLD = 'acc-old' as AccountId;
const OPEN = 'acc-open' as AccountId;
/** A second Account that is also named "Cash". */
const CASH_TOO = testAccount({ name: 'Cash' });
const FUEL = 'cat-fuel' as CategoryId;
const BIZ = 'biz' as BookId;

async function seed(database: Database, ...entries: Entry[]) {
  const now = utcMillis(1000);
  const statements = [
    {
      sql: `INSERT OR IGNORE INTO accounts (id, name, account_type, currency, is_default, created_at, updated_at)
        VALUES ('default', 'Cash', 'cash', 'CAD', 1, ?, ?)`,
      params: [now, now],
    },
    {
      sql: `INSERT INTO accounts (id, name, account_type, currency, is_closed, created_at, updated_at)
        VALUES (?, 'Old card', 'checking', 'CAD', 1, ?, ?)`,
      params: [OLD, now, now],
    },
    {
      sql: `INSERT INTO categories (id, name, kind, sort_order, created_at, updated_at)
        VALUES ('cat-groceries', 'Groceries', 'expense', 0, ?, ?)`,
      params: [now, now],
    },
    {
      sql: `INSERT INTO categories (id, name, kind, sort_order, created_at, updated_at)
        VALUES ('cat-fuel', 'Fuel', 'expense', 1, ?, ?)`,
      params: [now, now],
    },
    {
      sql: `INSERT INTO accounts (id, name, account_type, currency, created_at, updated_at)
        VALUES (?, 'Chequing', 'checking', 'CAD', ?, ?)`,
      params: [OPEN, now, now],
    },
    {
      sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
        VALUES ('biz', 'Business', 'business', ?, ?)`,
      params: [now, now],
    },
    accountStatement(CASH_TOO),
    ...entries.map(createEntryStatement),
  ];
  const saved = await database.tracker.write('entry:seed', statements);
  expect(saved.saved).toBe(true);
}

const pair = (group: string, accountOut: AccountId, accountIn: AccountId): [Entry, Entry] => [
  entry(`${group}-out`, {
    transferGroup: group,
    kind: 'transfer',
    direction: 'outflow',
    accountId: accountOut,
    categoryId: null,
  }),
  entry(`${group}-in`, {
    transferGroup: group,
    kind: 'transfer',
    direction: 'inflow',
    accountId: accountIn,
    categoryId: null,
  }),
];

const markerCount = (database: Database) =>
  database.client.query<{ n: number }>('SELECT COUNT(*) AS n FROM delete_markers');

async function selectionOf(database: Database, keys: string[]) {
  return getSelectionRows(database.client, keys);
}

describe('useBulkDelete', () => {
  it('moves entries and a Transfer into one group with names in the titles', async () => {
    const database = await openDatabase();
    const [out, into] = pair('g-1', 'default' as AccountId, CASH_TOO.id);
    await seed(database, entry('e1'), entry('e2'), out, into);
    const rows = await selectionOf(database, ['e1', 'e2', 'transfer:g-1']);
    const { result } = renderHook(() => useBulkDelete(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows }));

    expect(outcome.done).toEqual({ entries: 2, transfers: 1 });
    expect(outcome.skipped).toEqual([]);
    expect(outcome.groupId).not.toBeNull();
    for (const id of ['e1', 'e2', out.id, into.id]) {
      expect(await getEntry(database.client, id as Entry['id'])).toBeNull();
    }
    const items = await getGroupItems(database.client, outcome.groupId ?? '');
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.title).sort()).toEqual([
      'Cash → Cash',
      'Groceries',
      'Groceries',
    ]);
    const [{ n }] = (await markerCount(database)) as [{ n: number }];
    expect(n).toBe(4);
  });

  it('deletes both halves when the selection holds one half by its id', async () => {
    const database = await openDatabase();
    const [out, into] = pair('g-3', 'default' as AccountId, CASH_TOO.id);
    await seed(database, out, into);
    // The partner had not paged in yet, so the list keyed the row by its own id.
    const rows = await selectionOf(database, [out.id]);
    const { result } = renderHook(() => useBulkDelete(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows }));

    expect(outcome.done).toEqual({ entries: 0, transfers: 1 });
    expect(await getEntry(database.client, out.id)).toBeNull();
    expect(await getEntry(database.client, into.id)).toBeNull();
  });

  it('skips Closed Account rows and counts them', async () => {
    const database = await openDatabase();
    const closedPair = pair('g-2', OLD, 'default' as AccountId);
    await seed(database, entry('e1'), entry('e2', { accountId: OLD }), ...closedPair);
    const rows = await selectionOf(database, ['e1', 'e2', 'transfer:g-2']);
    const { result } = renderHook(() => useBulkDelete(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows }));

    expect(outcome.done).toEqual({ entries: 1, transfers: 0 });
    expect(outcome.skipped).toEqual([{ reason: 'closed', count: 2 }]);
    expect(await getEntry(database.client, 'e2' as Entry['id'])).not.toBeNull();
    expect(await getEntry(database.client, closedPair[0].id)).not.toBeNull();
  });

  it('writes nothing when no row is eligible', async () => {
    const database = await openDatabase();
    await seed(database, entry('e2', { accountId: OLD }));
    const rows = await selectionOf(database, ['e2']);
    const { result } = renderHook(() => useBulkDelete(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows }));

    expect(outcome).toEqual({
      groupId: null,
      done: { entries: 0, transfers: 0 },
      skipped: [{ reason: 'closed', count: 1 }],
    });
    expect(await getEntry(database.client, 'e2' as Entry['id'])).not.toBeNull();
    expect((await markerCount(database))[0]?.n).toBe(0);
  });

  it('reads the rows again at write time, so a row gone since is not counted', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'), entry('e2'));
    const rows = await selectionOf(database, ['e1', 'e2']);
    await database.tracker.write('entry:gone', [
      { sql: 'DELETE FROM entries WHERE id = ?', params: ['e2'] },
    ]);
    const { result } = renderHook(() => useBulkDelete(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows }));

    expect(outcome.done).toEqual({ entries: 1, transfers: 0 });
  });

  it('writes nothing when the batch fails', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'), entry('e2'));
    const rows = await selectionOf(database, ['e1', 'e2']);
    // A trigger refuses e2's bin row, so the batch fails after e1's rows went in.
    const wrapper = wrapperFor(database);
    const { result } = renderHook(() => useBulkDelete(), { wrapper });
    await database.tracker.write('entry:trigger', [
      {
        sql: `CREATE TRIGGER fail_bin BEFORE INSERT ON recently_deleted
          WHEN NEW.item_id = 'e2' BEGIN SELECT RAISE(ABORT, 'forced'); END`,
        params: [],
      },
    ]);

    await act(() => result.current.mutateAsync({ rows }).catch(() => undefined));

    expect(await getEntry(database.client, 'e1' as Entry['id'])).not.toBeNull();
    expect(await getEntry(database.client, 'e2' as Entry['id'])).not.toBeNull();
    expect((await markerCount(database))[0]?.n).toBe(0);
  });

  it('is undone as one group by useUndoGroup', async () => {
    const database = await openDatabase();
    const [out, into] = pair('g-1', 'default' as AccountId, CASH_TOO.id);
    await seed(database, entry('e1'), out, into);
    const rows = await selectionOf(database, ['e1', 'transfer:g-1']);
    const wrapper = wrapperFor(database);
    const del = renderHook(() => useBulkDelete(), { wrapper });
    const undo = renderHook(() => useUndoGroup(), { wrapper });
    const outcome = await act(() => del.result.current.mutateAsync({ rows }));

    await act(() => undo.result.current.mutateAsync(outcome.groupId ?? ''));

    for (const id of ['e1', out.id, into.id]) {
      expect(await getEntry(database.client, id as Entry['id'])).not.toBeNull();
    }
    expect(await getGroupItems(database.client, outcome.groupId ?? '')).toEqual([]);
  });
});

function need<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

const row = (database: Database, id: string) =>
  database.client.query<{
    category_id: string | null;
    account_id: string;
    book_id: string | null;
    amount: number;
    updated_at: number;
  }>('SELECT category_id, account_id, book_id, amount, updated_at FROM entries WHERE id = ?', [id]);

const categoryPick = {
  action: 'category',
  categoryId: FUEL,
  subcategoryId: null,
  pickedKind: 'expense',
} as const;

const archiveBusiness = (database: Database) =>
  database.tracker.write('book:archive', [
    { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [BIZ] },
  ]);

async function bump(database: Database, id: string) {
  await database.tracker.write('entry:bump', [
    { sql: 'UPDATE entries SET updated_at = 9000, title = ? WHERE id = ?', params: ['moved', id] },
  ]);
}

describe('useBulkEdit', () => {
  it('writes only the changed fields and stamps at least 1 ms newer', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1', { updatedAt: utcMillis(2000) }), entry('e2'));
    const rows = await selectionOf(database, ['e1', 'e2']);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, pick: categoryPick }));

    expect(outcome.done).toEqual({ entries: 2, transfers: 0 });
    expect(outcome.skipped).toEqual([]);
    const [after] = await row(database, 'e1');
    expect(after).toMatchObject({ category_id: FUEL, account_id: 'default', amount: 1200 });
    expect(after?.updated_at).toBeGreaterThan(2000);
  });

  it('moves entries to an Account and to a Book, leaving other fields alone', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'));
    const rows = await selectionOf(database, ['e1']);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const toOpen = { action: 'account', accountId: OPEN, viewedBookId: null } as const;
    await act(() => result.current.mutateAsync({ rows, pick: toOpen }));
    expect((await row(database, 'e1'))[0]).toMatchObject({
      account_id: OPEN,
      category_id: 'cat-groceries',
      book_id: 'home',
    });
    const again = await selectionOf(database, ['e1']);
    await act(() =>
      result.current.mutateAsync({ rows: again, pick: { action: 'book', bookId: BIZ } }),
    );
    expect((await row(database, 'e1'))[0]).toMatchObject({ account_id: OPEN, book_id: BIZ });
  });

  it('moves the Book with the Account row by row, and Undo puts both back (02 §4.2.4)', async () => {
    const database = await openDatabase();
    const side = 'side' as BookId;
    const from = testAccount({ id: 'acc-side' as AccountId, name: 'Side bank' });
    await seed(
      database,
      entry('no-default'),
      entry('followed', { accountId: from.id, bookId: side }),
      entry('by-hand', { accountId: from.id, bookId: HOME_BOOK_ID }),
    );
    await database.tracker.write('account:defaults', [
      {
        sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
          VALUES (?, 'Side', 'business', 1000, 1000)`,
        params: [side],
      },
      accountStatement(from),
      { sql: 'UPDATE accounts SET default_book_id = ? WHERE id = ?', params: [side, from.id] },
      { sql: 'UPDATE accounts SET default_book_id = ? WHERE id = ?', params: [BIZ, OPEN] },
    ]);
    const ids = ['no-default', 'followed', 'by-hand'];
    const places = async () => {
      const found = await Promise.all(ids.map((id) => row(database, id)));
      return found.map(([one]) => [one?.account_id, one?.book_id]);
    };
    const before = await places();
    const rows = await selectionOf(database, ids);
    const wrapper = wrapperFor(database);
    const edit = renderHook(() => useBulkEdit(), { wrapper });
    const undo = renderHook(() => useUndoBulkEdit(), { wrapper });
    const pick = { action: 'account', accountId: OPEN, viewedBookId: null } as const;

    const outcome = await act(() => edit.result.current.mutateAsync({ rows, pick }));

    expect(outcome.done.entries).toBe(3);
    expect(outcome.rebooked).toEqual({ count: 2, bookName: 'Business' });
    expect(await places()).toEqual([
      [OPEN, BIZ],
      [OPEN, BIZ],
      [OPEN, HOME_BOOK_ID],
    ]);
    await act(() => undo.result.current.mutateAsync(need(outcome.token)));
    expect(await places()).toEqual(before);
  });

  it('skips closed, Transfer and Balance Correction rows, untouched', async () => {
    const database = await openDatabase();
    const [out, into] = pair('g-1', 'default' as AccountId, CASH_TOO.id);
    await seed(
      database,
      entry('e1'),
      entry('closed', { accountId: OLD }),
      entry('bc', { kind: 'balance-correction' }),
      out,
      into,
    );
    const rows = await selectionOf(database, ['e1', 'closed', 'bc', 'transfer:g-1']);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, pick: categoryPick }));

    expect(outcome.done).toEqual({ entries: 1, transfers: 0 });
    expect(outcome.skipped).toEqual([
      { reason: 'closed', count: 1 },
      { reason: 'transfer', count: 1 },
      { reason: 'balance-correction', count: 1 },
    ]);
    expect((await row(database, 'closed'))[0]?.category_id).toBe('cat-groceries');
    expect((await row(database, 'bc'))[0]?.category_id).toBe('cat-groceries');
  });

  it('skips a row changed since the dialog read it, or gone, and counts it last', async () => {
    const database = await openDatabase();
    await seed(
      database,
      entry('e1'),
      entry('e2'),
      entry('e3'),
      entry('closed', { accountId: OLD }),
    );
    const rows = await selectionOf(database, ['e1', 'e2', 'e3', 'closed']);
    await bump(database, 'e2');
    await database.tracker.write('entry:gone', [
      { sql: 'DELETE FROM entries WHERE id = ?', params: ['e3'] },
    ]);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, pick: categoryPick }));

    expect(outcome.done.entries).toBe(1);
    expect(outcome.skipped).toEqual([
      { reason: 'closed', count: 1 },
      { reason: 'changed', count: 2 },
    ]);
    expect((await row(database, 'e1'))[0]?.category_id).toBe(FUEL);
    expect((await row(database, 'e2'))[0]).toMatchObject({
      category_id: 'cat-groceries',
      updated_at: 9000,
    });
  });

  it('skips a Transfer on a Book move as one row, never writing either half (ADR 0019)', async () => {
    const database = await openDatabase();
    const [out, into] = pair('g-1', 'default' as AccountId, OPEN);
    await seed(database, entry('e1'), out, into);
    const rows = await selectionOf(database, ['e1', 'transfer:g-1']);
    await bump(database, 'e1');
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() =>
      result.current.mutateAsync({ rows, pick: { action: 'book', bookId: BIZ } }),
    );

    expect(outcome.done).toEqual({ entries: 0, transfers: 0 });
    expect(outcome.skipped).toEqual([
      { reason: 'transfer', count: 1 },
      { reason: 'changed', count: 1 },
    ]);
    expect((await row(database, out.id))[0]?.book_id).toBe('home');
  });

  it('counts a row the target Account cannot take as changed, untouched', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'), entry('usd', { currency: 'USD' as Entry['currency'] }));
    const rows = await selectionOf(database, ['e1', 'usd']);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });
    const move = { action: 'account', accountId: OPEN, viewedBookId: null } as const;

    const outcome = await act(() => result.current.mutateAsync({ rows, pick: move }));
    expect(outcome.done.entries).toBe(1);
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
    expect((await row(database, 'usd'))[0]?.account_id).toBe('default');

    await database.tracker.write('account:close', [
      { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [OPEN] },
    ]);
    const back = await selectionOf(database, ['usd']);
    const closed = await act(() => result.current.mutateAsync({ rows: back, pick: move }));
    expect(closed.token).toBeNull();
    expect(closed.skipped).toEqual([{ reason: 'changed', count: 1 }]);
  });

  it.each([
    ['archived', 'UPDATE books SET is_archived = 1 WHERE id = ?'],
    ['deleted', 'DELETE FROM books WHERE id = ?'],
  ])('puts no entry in a Book %s since the dialog, and counts it as changed', async (_, sql) => {
    const database = await openDatabase();
    await seed(database, entry('e1'));
    const before = (await row(database, 'e1'))[0];
    const rows = await selectionOf(database, ['e1']);
    await database.tracker.write('book:gone', [{ sql, params: [BIZ] }]);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() =>
      result.current.mutateAsync({ rows, pick: { action: 'book', bookId: BIZ } }),
    );

    expect(outcome.token).toBeNull();
    expect(outcome.done.entries).toBe(0);
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
    expect((await row(database, 'e1'))[0]).toEqual(before);
  });

  it('needs the Books only for a move to a Book or an Account', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'));
    const rows = await selectionOf(database, ['e1']);
    await database.tracker.write('book:unreadable', [
      { sql: 'ALTER TABLE books RENAME TO books_away' },
    ]);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const toBook = { action: 'book', bookId: HOME_BOOK_ID } as const;
    await act(() => expect(result.current.mutateAsync({ rows, pick: toBook })).rejects.toThrow());
    const toAccount = { action: 'account', accountId: OPEN, viewedBookId: null } as const;
    await act(() =>
      expect(result.current.mutateAsync({ rows, pick: toAccount })).rejects.toThrow(),
    );
    const changed = await act(() => result.current.mutateAsync({ rows, pick: categoryPick }));

    expect(changed.done.entries).toBe(1);
    expect((await row(database, 'e1'))[0]?.category_id).toBe(FUEL);
  });

  it('leaves out only the entries not yet in the archived Book', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'), entry('in', { bookId: BIZ }));
    await archiveBusiness(database);
    const rows = await selectionOf(database, ['e1', 'in']);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() =>
      result.current.mutateAsync({ rows, pick: { action: 'book', bookId: BIZ } }),
    );

    expect(outcome.token).toBeNull();
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
    expect((await row(database, 'e1'))[0]?.book_id).toBe('home');
    expect((await row(database, 'in'))[0]?.book_id).toBe(BIZ);
  });

  it('Undo puts entries back into the archived Book they were moved out of', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1', { bookId: BIZ }), entry('e2', { bookId: BIZ }));
    await archiveBusiness(database);
    const rows = await selectionOf(database, ['e1', 'e2']);
    const wrapper = wrapperFor(database);
    const edit = renderHook(() => useBulkEdit(), { wrapper });
    const undo = renderHook(() => useUndoBulkEdit(), { wrapper });
    const home = { action: 'book', bookId: HOME_BOOK_ID } as const;
    const outcome = await act(() => edit.result.current.mutateAsync({ rows, pick: home }));
    expect((await row(database, 'e1'))[0]?.book_id).toBe('home');

    const undone = await act(() => undo.result.current.mutateAsync(need(outcome.token)));

    expect(undone).toEqual({ restored: 2, left: 0 });
    for (const id of ['e1', 'e2']) expect((await row(database, id))[0]?.book_id).toBe(BIZ);
  });

  it('writes nothing and gives no token when nothing is eligible', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'));
    const rows = await selectionOf(database, ['e1']);
    await bump(database, 'e1');
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, pick: categoryPick }));

    expect(outcome.token).toBeNull();
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
  });

  it('writes nothing when the batch fails', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'), entry('e2'));
    const rows = await selectionOf(database, ['e1', 'e2']);
    await database.tracker.write('entry:trigger', [
      {
        sql: `CREATE TRIGGER fail_edit BEFORE UPDATE ON entries
          WHEN NEW.id = 'e2' BEGIN SELECT RAISE(ABORT, 'forced'); END`,
        params: [],
      },
    ]);
    const { result } = renderHook(() => useBulkEdit(), { wrapper: wrapperFor(database) });

    await act(() =>
      result.current.mutateAsync({ rows, pick: categoryPick }).catch(() => undefined),
    );

    expect((await row(database, 'e1'))[0]?.category_id).toBe('cat-groceries');
    expect((await row(database, 'e2'))[0]?.category_id).toBe('cat-groceries');
  });

  it('is undone to the old values, leaving rows changed or deleted since alone', async () => {
    const database = await openDatabase();
    await seed(database, entry('e1'), entry('e2'), entry('e3'));
    const rows = await selectionOf(database, ['e1', 'e2', 'e3']);
    const wrapper = wrapperFor(database);
    const edit = renderHook(() => useBulkEdit(), { wrapper });
    const undo = renderHook(() => useUndoBulkEdit(), { wrapper });
    const outcome = await act(() => edit.result.current.mutateAsync({ rows, pick: categoryPick }));
    await bump(database, 'e2');
    await database.tracker.write('entry:gone', [
      { sql: 'DELETE FROM entries WHERE id = ?', params: ['e3'] },
    ]);
    const stamped = (await row(database, 'e1'))[0]?.updated_at ?? 0;

    const undone = await act(() => undo.result.current.mutateAsync(need(outcome.token)));

    expect(undone).toEqual({ restored: 1, left: 2 });
    const [e1] = await row(database, 'e1');
    expect(e1?.category_id).toBe('cat-groceries');
    expect(e1?.updated_at).toBeGreaterThan(stamped);
    expect((await row(database, 'e2'))[0]?.category_id).toBe(FUEL);
  });
});

const closedEntry = (id: string, overrides: Partial<Entry> = {}) =>
  entry(id, { accountId: OLD, ...overrides });

describe('useBulkCopy', () => {
  it('copies each Closed Account Standard Entry once, leaving the originals', async () => {
    const database = await openDatabase();
    await seed(database, closedEntry('c1', { title: 'Gas' }), closedEntry('c2'), entry('open'));
    const rows = await selectionOf(database, ['c1', 'c2', 'open']);
    const { result } = renderHook(() => useBulkCopy(), { wrapper: wrapperFor(database) });

    const outcome = await act(() =>
      result.current.mutateAsync({ rows, targetId: OPEN, viewedBookId: null }),
    );

    expect(outcome.done).toEqual({ entries: 2, transfers: 0 });
    expect(outcome.skipped).toEqual([{ reason: 'not-closed', count: 1 }]);
    expect(outcome.token?.copies).toHaveLength(2);
    const onOpen = await database.client.query<{ id: string; title: string; account_id: string }>(
      'SELECT id, title, account_id FROM entries WHERE account_id = ?',
      [OPEN],
    );
    expect(onOpen).toHaveLength(2);
    expect(onOpen.map((r) => r.title).sort()).toEqual(['', 'Gas']);
    expect((await row(database, 'c1'))[0]?.account_id).toBe(OLD);
  });

  it('counts a row the target cannot take as changed, not dropped', async () => {
    const database = await openDatabase();
    await seed(
      database,
      closedEntry('c1'),
      closedEntry('usd', { currency: 'USD' as Entry['currency'] }),
    );
    const rows = await selectionOf(database, ['c1', 'usd']);
    const { result } = renderHook(() => useBulkCopy(), { wrapper: wrapperFor(database) });

    const outcome = await act(() =>
      result.current.mutateAsync({ rows, targetId: OPEN, viewedBookId: null }),
    );

    expect(outcome.done.entries).toBe(1);
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
  });

  it('writes nothing when the batch fails', async () => {
    const database = await openDatabase();
    await seed(database, closedEntry('c1'), closedEntry('c2'));
    const rows = await selectionOf(database, ['c1', 'c2']);
    await database.tracker.write('entry:trigger', [
      {
        sql: `CREATE TRIGGER fail_copy BEFORE INSERT ON entries
          WHEN NEW.account_id = '${OPEN}' AND NEW.id > (SELECT MIN(id) FROM entries WHERE account_id = '${OPEN}')
          BEGIN SELECT RAISE(ABORT, 'forced'); END`,
        params: [],
      },
    ]);
    // The second copy is refused by a trigger only after the first went in.
    await database.tracker.write('entry:pre', [
      createEntryStatement(entry('seed-open', { accountId: OPEN, id: '0' as Entry['id'] })),
    ]);
    const { result } = renderHook(() => useBulkCopy(), { wrapper: wrapperFor(database) });

    await act(() =>
      result.current
        .mutateAsync({ rows, targetId: OPEN, viewedBookId: null })
        .catch(() => undefined),
    );

    const onOpen = await database.client.query<{ n: number }>(
      'SELECT COUNT(*) AS n FROM entries WHERE account_id = ?',
      [OPEN],
    );
    expect(onOpen[0]?.n).toBe(1);
  });

  it('is undone by removing unchanged copies with markers and no bin row (D4)', async () => {
    const database = await openDatabase();
    await seed(database, closedEntry('c1'), closedEntry('c2'));
    const rows = await selectionOf(database, ['c1', 'c2']);
    const wrapper = wrapperFor(database);
    const copy = renderHook(() => useBulkCopy(), { wrapper });
    const undo = renderHook(() => useUndoBulkCopy(), { wrapper });
    const outcome = await act(() =>
      copy.result.current.mutateAsync({ rows, targetId: OPEN, viewedBookId: null }),
    );
    const [edited, untouched] = outcome.token?.copies ?? [];
    await bump(database, edited?.id ?? '');

    const undone = await act(() => undo.result.current.mutateAsync(need(outcome.token)));

    expect(undone).toEqual({ removed: 1, left: 1 });
    expect(await getEntry(database.client, need(untouched).id)).toBeNull();
    expect(await getEntry(database.client, need(edited).id)).not.toBeNull();
    const markers = await database.client.query<{ row_id: string }>(
      'SELECT row_id FROM delete_markers',
    );
    expect(markers.map((m) => m.row_id)).toEqual([untouched?.id]);
    const bin = await database.client.query<{ n: number }>(
      'SELECT COUNT(*) AS n FROM recently_deleted',
    );
    expect(bin[0]?.n).toBe(0);
  });
});
