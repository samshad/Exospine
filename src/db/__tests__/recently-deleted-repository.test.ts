// @vitest-environment node
import {
  type AccountId,
  type BookId,
  buildDeleteBundle,
  type CategoryId,
  type SavedTitleId,
  DEFAULT_ACCOUNT_ID,
  EMPTY_CLOSE_PLAN,
  type EntryId,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { closeAccountStatements } from '../repositories/account-close-statements';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import { deleteBookStatements } from '../repositories/book-delete-repository';
import {
  archiveBookStatements,
  createBookStatement,
  listBooks,
} from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import {
  bookSeed,
  categorySeed,
  savedTitleSeed,
  testBook,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  planRestoreGroup,
  planRestoreItem,
  restoreItemsStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import type { Database } from '../startup/start-database';
import {
  binAccount as account,
  binEntry as entry,
  binned,
  DAY,
  markerRows,
  openBinDatabase as openDatabase,
  writeBin as write,
} from '../testing/bin-fixture';

const now = utcMillis(100 * DAY);

const restoreOne = async (database: Database, itemId: string, target?: AccountId) => {
  const plan = await planRestoreItem(database.client, itemId, utcMillis(now), target);
  await write(database, plan.statements);
  return plan.outcome;
};

describe('restore one', () => {
  it('puts the Entry back stamped after its marker, drops the item and writes a marker', async () => {
    const database = await openDatabase();
    const itemId = await binned(database, entry('e1', { updatedAt: utcMillis(now + 9000) }));
    const [marker] = await markerRows(database, 'entries');

    expect(await restoreOne(database, itemId)).toEqual({ kind: 'restored' });

    const back = await getEntry(database.client, 'e1' as EntryId);
    expect(back?.updatedAt).toBeGreaterThanOrEqual((marker?.deleted_at ?? 0) + 1);
    expect(await getBinItem(database.client, itemId)).toBeNull();
    expect(await markerRows(database, 'recently_deleted')).toHaveLength(1);
  });

  it('refuses a closed Account without a pick and keeps the item', async () => {
    const database = await openDatabase();
    await write(database, [
      ...createAccountStatements(account('a-closed'), null, utcMillis(1)),
      ...closeAccountStatements(account('a-closed'), null, EMPTY_CLOSE_PLAN, utcMillis(2), 'g'),
    ]);
    const itemId = await binned(database, entry('e1', { accountId: 'a-closed' as AccountId }));

    const outcome = await restoreOne(database, itemId);
    expect(outcome).toMatchObject({ kind: 'refused', check: { kind: 'account-closed' } });
    expect(await getBinItem(database.client, itemId)).not.toBeNull();
    expect(await getEntry(database.client, 'e1' as EntryId)).toBeNull();

    // A pick outside the offered targets is refused too.
    expect(await restoreOne(database, itemId, 'nope' as AccountId)).toMatchObject({
      kind: 'refused',
    });
  });

  it('restores to the picked Account and keeps the original Book', async () => {
    const database = await openDatabase();
    await write(database, [
      ...createAccountStatements(account('a-closed'), null, utcMillis(1)),
      ...closeAccountStatements(account('a-closed'), null, EMPTY_CLOSE_PLAN, utcMillis(2), 'g'),
    ]);
    const itemId = await binned(
      database,
      entry('e1', { accountId: 'a-closed' as AccountId, bookId: 'home' as BookId }),
    );

    expect(await restoreOne(database, itemId, DEFAULT_ACCOUNT_ID)).toEqual({ kind: 'restored' });

    const back = await getEntry(database.client, 'e1' as EntryId);
    expect(back?.accountId).toBe(DEFAULT_ACCOUNT_ID);
    expect(back?.bookId).toBe('home');
    expect(await getBinItem(database.client, itemId)).toBeNull();
  });

  it('reports an item that is already gone', async () => {
    const database = await openDatabase();
    expect(await restoreOne(database, 'missing')).toEqual({ kind: 'gone' });
  });
});

/** Overwrites one stored summary column of an item; the rows kept inside it stay as they were. */
const setSummary = async (
  database: Database,
  itemId: string,
  column: 'currency' | 'entry_date',
  value: string,
) => {
  await write(database, [
    { sql: `UPDATE recently_deleted SET ${column} = ? WHERE id = ?`, params: [value, itemId] },
  ]);
  expect(
    await database.client.query(`SELECT ${column} FROM recently_deleted WHERE id = ?`, [itemId]),
  ).toEqual([{ [column]: value }]);
};

/** The item as `getBinItem` and as `listAllBinItems` read it. */
const bothReads = async (database: Database, itemId: string) => [
  await getBinItem(database.client, itemId),
  ...(await listAllBinItems(database.client)),
];

const datedEntry = (over: Parameters<typeof entry>[1] = {}) =>
  entry('e1', { occurredOn: '2026-11-03' as never, ...over });

describe('the typed currency and date of an item', () => {
  it('reads a valid stored currency and date exactly', async () => {
    const database = await openDatabase();
    const itemId = await binned(database, datedEntry({ currency: 'USD' as never }));

    const read = { itemId: 'e1', currency: 'USD', entryDate: '2026-11-03' };
    expect(await bothReads(database, itemId)).toMatchObject([read, read]);
  });

  it.each([' usd ', 'usd'])('reads the stored currency "%s" as USD', async (stored) => {
    const database = await openDatabase();
    const itemId = await binned(database, datedEntry());
    await setSummary(database, itemId, 'currency', stored);

    const read = { itemId: 'e1', currency: 'USD', entryDate: '2026-11-03' };
    expect(await bothReads(database, itemId)).toMatchObject([read, read]);
  });

  it.each(['not a date', '2026-02-30', ''])(
    'lists an item with the stored date "%s" without a date, and restores it',
    async (stored) => {
      const database = await openDatabase();
      const itemId = await binned(database, datedEntry());
      await setSummary(database, itemId, 'entry_date', stored);

      const read = { itemId: 'e1', currency: 'CAD', entryDate: null };
      expect(await bothReads(database, itemId)).toMatchObject([read, read]);
      expect(await restoreOne(database, itemId)).toEqual({ kind: 'restored' });
      expect(await getEntry(database.client, 'e1' as EntryId)).toMatchObject({
        currency: 'CAD',
        occurredOn: '2026-11-03',
      });
    },
  );

  it.each(['??', ''])(
    'lists an item with the stored currency "%s" without a currency, and restores it',
    async (stored) => {
      const database = await openDatabase();
      const itemId = await binned(database, datedEntry());
      await setSummary(database, itemId, 'currency', stored);

      const read = { itemId: 'e1', currency: null, entryDate: '2026-11-03' };
      expect(await bothReads(database, itemId)).toMatchObject([read, read]);
      expect(await restoreOne(database, itemId)).toEqual({ kind: 'restored' });
      expect(await getEntry(database.client, 'e1' as EntryId)).toMatchObject({
        currency: 'CAD',
        occurredOn: '2026-11-03',
      });
    },
  );

  it('still refuses a closed Account when the currency is unreadable, and takes a pick', async () => {
    const database = await openDatabase();
    await write(database, [
      ...createAccountStatements(account('a-closed'), null, utcMillis(1)),
      ...closeAccountStatements(account('a-closed'), null, EMPTY_CLOSE_PLAN, utcMillis(2), 'g'),
    ]);
    const itemId = await binned(database, datedEntry({ accountId: 'a-closed' as AccountId }));
    await setSummary(database, itemId, 'currency', '??');

    expect(await restoreOne(database, itemId)).toMatchObject({
      kind: 'refused',
      check: { kind: 'account-closed' },
    });
    expect(await getBinItem(database.client, itemId)).not.toBeNull();
    expect(await getEntry(database.client, 'e1' as EntryId)).toBeNull();

    expect(await restoreOne(database, itemId, DEFAULT_ACCOUNT_ID)).toEqual({ kind: 'restored' });
    expect(await getEntry(database.client, 'e1' as EntryId)).toMatchObject({
      accountId: DEFAULT_ACCOUNT_ID,
      currency: 'CAD',
      amount: 1200,
    });
    expect(await getBinItem(database.client, itemId)).toBeNull();
  });
});

describe('restore group', () => {
  it('restores the eligible items in one transaction and counts the kept one', async () => {
    const database = await openDatabase();
    await write(database, [
      ...createAccountStatements(account('a-closed'), null, utcMillis(1)),
      ...closeAccountStatements(account('a-closed'), null, EMPTY_CLOSE_PLAN, utcMillis(2), 'g'),
    ]);
    const good = entry('e1');
    const stuck = entry('e2', { accountId: 'a-closed' as AccountId });
    await database.tracker.write('entry:seed', [good, stuck].map(createEntryStatement));
    const bundle = buildDeleteBundle(
      [
        { type: 'entry', entry: good, categoryName: null },
        { type: 'entry', entry: stuck, categoryName: null },
      ],
      utcMillis(5000),
      'grp',
    );
    await write(database, deleteBundleStatements(bundle));

    const plan = await planRestoreGroup(database.client, 'grp', now);
    await write(database, plan.statements);

    expect({ restored: plan.restored, kept: plan.kept }).toEqual({ restored: 1, kept: 1 });
    expect(await getEntry(database.client, 'e1' as EntryId)).not.toBeNull();
    expect(await getEntry(database.client, 'e2' as EntryId)).toBeNull();
    expect((await listAllBinItems(database.client)).map((item) => item.itemId)).toEqual(['e2']);
  });
});

describe('a late Undo or restore after the item was dropped', () => {
  it('does not put the rows back (the insert needs the bin row)', async () => {
    const database = await openDatabase();
    const itemId = await binned(database, entry('e1'));
    const item = await getBinItem(database.client, itemId);
    if (item === null) throw new Error('item missing');
    await write(database, deleteForeverStatements(item, now));

    await write(database, restoreItemsStatements([item], now));
    await write(database, restoreStatements(item, now));

    expect(await getEntry(database.client, 'e1' as EntryId)).toBeNull();
  });
});

describe('a live row with the same id already exists', () => {
  const withLiveRow = async () => {
    const database = await openDatabase();
    const itemId = await binned(database, entry('e1', { title: 'deleted' }));
    await database.tracker.write('entry:e1', [
      createEntryStatement(entry('e1', { title: 'live' })),
    ]);
    return { database, itemId };
  };

  it('Restore skips the row, keeps the live one and still drops the item', async () => {
    const { database, itemId } = await withLiveRow();

    expect(await restoreOne(database, itemId)).toEqual({ kind: 'restored' });

    expect((await getEntry(database.client, 'e1' as EntryId))?.title).toBe('live');
    expect(await getBinItem(database.client, itemId)).toBeNull();
  });

  it('Undo and Restore all do not fail the transaction either', async () => {
    const { database, itemId } = await withLiveRow();
    const item = await getBinItem(database.client, itemId);
    if (item === null) throw new Error('item missing');

    await write(database, restoreItemsStatements([item], now));

    expect((await getEntry(database.client, 'e1' as EntryId))?.title).toBe('live');
    expect(await listAllBinItems(database.client)).toEqual([]);

    const again = await withLiveRow();
    const plan = await planRestoreGroup(again.database.client, 'g-e1', now);
    await write(again.database, plan.statements);
    expect(await getBinItem(again.database.client, again.itemId)).toBeNull();
  });
});

describe('restore account', () => {
  const binAccountItem = async (
    database: Database,
    id: string,
    defaultBookId: BookId | null,
    isClosed = false,
  ) => {
    const acc = { ...account(id), defaultBookId, isClosed };
    const bundle = buildDeleteBundle([{ type: 'account', account: acc }], now, `g-${id}`);
    await write(database, [
      ...bundle.items.map((item) => ({
        sql: `INSERT INTO recently_deleted (
            id, group_id, item_type, item_id, rows_json, title, amount_minor, currency,
            entry_date, account_ids, category_ids, book_ids, deleted_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          item.id,
          item.groupId,
          item.itemType,
          item.itemId,
          JSON.stringify(item.payload),
          item.title,
          item.amountMinor,
          item.currency,
          item.entryDate,
          JSON.stringify(item.accountIds),
          JSON.stringify(item.categoryIds),
          JSON.stringify(item.bookIds),
          item.deletedAt,
          item.createdAt,
          item.updatedAt,
        ],
      })),
    ]);
    return `${bundle.groupId}:${id}`;
  };

  it('brings the Account back open and keeps an active defaultBookId', async () => {
    const database = await openDatabase();
    const biz = {
      id: 'biz-1' as BookId,
      name: 'Studio',
      kind: 'business' as const,
      colour: null,
      icon: null,
      sortOrder: 1,
      isDefault: false,
      isArchived: false,
    };
    await write(database, [createBookStatement(biz, utcMillis(1))]);
    const itemId = await binAccountItem(database, 'a-biz', 'biz-1' as BookId, true);

    expect(await restoreOne(database, itemId)).toEqual({ kind: 'restored' });

    const restored = (await listAccounts(database.client)).find((a) => a.id === 'a-biz');
    expect(restored?.isClosed).toBe(false);
    expect(restored?.defaultBookId).toBe('biz-1');
    expect(await getBinItem(database.client, itemId)).toBeNull();
  });

  it('clears defaultBookId to null when its Book is missing or archived', async () => {
    const database = await openDatabase();
    const archivedBook = {
      id: 'biz-arch' as BookId,
      name: 'Old Studio',
      kind: 'business' as const,
      colour: null,
      icon: null,
      sortOrder: 1,
      isDefault: false,
      isArchived: false,
    };
    await write(database, [
      createBookStatement(archivedBook, utcMillis(1)),
      ...archiveBookStatements(archivedBook.id, utcMillis(2)),
    ]);

    const itemArchived = await binAccountItem(database, 'a-arch', 'biz-arch' as BookId);
    const itemMissing = await binAccountItem(database, 'a-miss', 'biz-gone' as BookId);

    expect(await restoreOne(database, itemArchived)).toEqual({ kind: 'restored' });
    expect(await restoreOne(database, itemMissing)).toEqual({ kind: 'restored' });

    const accounts = await listAccounts(database.client);
    expect(accounts.find((a) => a.id === 'a-arch')?.defaultBookId).toBeNull();
    expect(accounts.find((a) => a.id === 'a-miss')?.defaultBookId).toBeNull();
  });
});

describe('restore of Category and Book items', () => {
  const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
  const title = testSavedTitle({ id: 't1' as SavedTitleId, categoryId: food.id });

  it('brings back a Category with its Saved Titles, newer than the marker', async () => {
    const database = await openDatabase();
    await write(database, [...categorySeed([food]), ...savedTitleSeed([title])]);
    const bundle = buildDeleteBundle(
      [{ type: 'category', category: food, subcategories: [], savedTitles: [title], limits: [] }],
      utcMillis(now + 9000),
      'g-cat',
    );
    await write(database, deleteBundleStatements(bundle));
    expect(await listSavedTitles(database.client)).toEqual([]);

    expect(await restoreOne(database, 'g-cat:food')).toEqual({ kind: 'restored' });

    expect((await listCategories(database.client)).map((c) => c.id)).toContain('food');
    expect((await listSavedTitles(database.client)).map((t) => t.id)).toEqual(['t1']);
    const [row] = await database.client.query<{ updated_at: number }>(
      "SELECT updated_at FROM categories WHERE id = 'food'",
    );
    expect(row?.updated_at).toBeGreaterThan(now + 9000);
    expect(await getBinItem(database.client, 'g-cat:food')).toBeNull();
  });

  it('skips a restored Saved Title whose pattern a live title now holds, silently', async () => {
    const database = await openDatabase();
    await write(database, [...categorySeed([food]), ...savedTitleSeed([title])]);
    const bundle = buildDeleteBundle(
      [{ type: 'category', category: food, subcategories: [], savedTitles: [title], limits: [] }],
      utcMillis(now + 9000),
      'g-cat',
    );
    await write(database, deleteBundleStatements(bundle));
    await write(database, savedTitleSeed([testSavedTitle({ id: 'other' as SavedTitleId })]));

    expect(await restoreOne(database, 'g-cat:food')).toEqual({ kind: 'restored' });

    expect((await listSavedTitles(database.client)).map((t) => t.id)).toEqual(['other']);
    expect((await listCategories(database.client)).map((c) => c.id)).toContain('food');
  });

  it('brings back a Book without giving default Books back', async () => {
    const database = await openDatabase();
    const studio = testBook({ id: 'studio' as BookId });
    await write(database, [
      ...bookSeed([studio]),
      ...createAccountStatements(
        { ...account('a1'), defaultBookId: studio.id },
        null,
        utcMillis(1),
      ),
    ]);
    await write(database, deleteBookStatements(studio, utcMillis(now + 9000), 'g-book'));
    expect((await listBooks(database.client)).map((b) => b.id)).toEqual(['home']);

    expect(await restoreOne(database, 'g-book:studio')).toEqual({ kind: 'restored' });

    expect((await listBooks(database.client)).map((b) => b.id).sort()).toEqual(['home', 'studio']);
    expect(
      (await listAccounts(database.client)).find((a) => a.id === 'a1')?.defaultBookId,
    ).toBeNull();
  });
});
