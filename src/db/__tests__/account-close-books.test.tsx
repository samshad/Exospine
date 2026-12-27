/** The Book write of a close when storage or another change comes between (02 §4.2.4, #705). */
import {
  type AccountClosePlan,
  type AccountId,
  type BookId,
  type CivilDate,
  type EntryId,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useCloseAccount, useUndoCloseAccount } from '../hooks/use-account-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const SHOP = 'shop' as BookId;
const SIDE = 'side' as BookId;
const THIRD = 'third' as BookId;
const FROM = testAccount({ id: 'from' as AccountId, name: 'Shop Visa', defaultBookId: SHOP });
const TO = testAccount({ id: 'to' as AccountId, name: 'Side Visa', defaultBookId: SIDE });
const OTHER = testAccount({ id: 'other' as AccountId, name: 'Other', defaultBookId: THIRD });
const DUE = '2027-01-05' as CivilDate;

/** Shop Visa with one waiting row in Shop per id, and the close that moves them as `moves` says. */
async function open(moves: Readonly<Record<string, AccountId>> = { e1: TO.id }) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const rows = Object.keys(moves).map((id) =>
    testEntry({
      id: id as EntryId,
      accountId: FROM.id,
      bookId: SHOP,
      categoryId: null,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: DUE,
      occurredOn: DUE,
    }),
  );
  await writeBin(database, [
    ...bookSeed([
      testBook({ id: SHOP, name: 'Shop' }),
      testBook({ id: SIDE, name: 'Side', sortOrder: 2 }),
      testBook({ id: THIRD, name: 'Third', sortOrder: 3 }),
    ]),
    ...[FROM, TO, OTHER].map((account) => accountStatement(account)),
    ...rows.map(createEntryStatement),
  ]);
  const wrapper = wrapperFor(database);
  const close = renderHook(() => useCloseAccount(), { wrapper });
  const undo = renderHook(() => useUndoCloseAccount(), { wrapper });
  const plan: AccountClosePlan = {
    moves: Object.entries(moves).map(([id, to]) => ({ ids: [id as EntryId], from: FROM.id, to })),
    stops: [],
  };
  const input = { account: FROM, primaryId: null, plan, viewedBookId: null };
  return {
    database,
    storage,
    plan,
    close: () => act(() => close.result.current.mutateAsync(input)),
    undo: undo.result,
  };
}

const placeOf = async (database: Database, id = 'e1') => {
  const [row] = await database.client.query<{ account_id: string; book_id: string }>(
    'SELECT account_id, book_id FROM entries WHERE id = ?',
    [id],
  );
  return [row?.account_id, row?.book_id];
};

/** Refuses the close's write, then runs `meanwhile` and lets the Save Tracker send it again. */
async function sentLater(app: Awaited<ReturnType<typeof open>>, meanwhile: string) {
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('refused'));
  await expect(app.close()).rejects.toThrow('Not saved yet');
  expect(await placeOf(app.database)).toEqual([FROM.id, SHOP]);
  app.storage.transaction = works;
  await works([
    { sql: 'UPDATE accounts SET default_book_id = NULL', params: [] },
    { sql: meanwhile, params: [] },
  ]);
  await act(() => app.database.tracker.flush());
}

describe('the Book write of a close', () => {
  it('ends the same when the write landed but its answer was lost, so it is sent again', async () => {
    const app = await open();
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = async (statements) => {
      await works(statements);
      throw new Error('answer lost');
    };
    await expect(app.close()).rejects.toThrow('Not saved yet');
    const stored = () => app.storage.query('SELECT * FROM entries');
    const landed = await stored();
    expect(await placeOf(app.database)).toEqual([TO.id, SIDE]);
    let sentAgain = 0;
    app.storage.transaction = (statements) => {
      sentAgain += 1;
      return works(statements);
    };

    await act(() => app.database.tracker.flush());

    expect(sentAgain).toBe(1);
    expect(await stored()).toEqual(landed);
  });

  it('moves the row and keeps its Book when the new Book is deleted before the retry', async () => {
    const app = await open();
    await sentLater(app, "DELETE FROM books WHERE id = 'side'");
    expect(await placeOf(app.database)).toEqual([TO.id, SHOP]);
  });

  it('keeps a Book picked before the retry', async () => {
    const app = await open();
    await sentLater(app, "UPDATE entries SET book_id = 'third'");
    expect(await placeOf(app.database)).toEqual([TO.id, THIRD]);
  });

  it('leaves a row paid before the retry where it is', async () => {
    const app = await open();
    await sentLater(app, "UPDATE entries SET status = 'posted', schedule_kind = NULL");
    expect(await placeOf(app.database)).toEqual([FROM.id, SHOP]);
  });

  it.each([
    ['the old one has been deleted', "DELETE FROM books WHERE id = 'shop'", FROM.id],
    ['the row moved to another Account', "UPDATE entries SET account_id = 'other'", OTHER.id],
  ])('Undo keeps the present Book when %s since', async (_, meanwhile, account) => {
    const app = await open();
    const { groupId, before, previousPrimary } = await app.close();
    await writeBin(app.database, [
      { sql: 'UPDATE accounts SET default_book_id = NULL', params: [] },
      { sql: meanwhile, params: [] },
    ]);

    await act(() =>
      app.undo.current.mutateAsync({
        accountId: FROM.id,
        plan: app.plan,
        groupId,
        before,
        previousPrimary,
      }),
    );

    expect(await placeOf(app.database)).toEqual([account, SIDE]);
  });

  it('counts the rows that changed Book, with no name when they went to two', async () => {
    const app = await open({ e1: TO.id, e2: OTHER.id });
    expect((await app.close()).rebooked).toEqual({ count: 2, bookName: null });
  });

  it('reports no Book change while no Business Book is active', async () => {
    const app = await open();
    await writeBin(app.database, [
      { sql: "UPDATE books SET is_archived = 1 WHERE kind = 'business'", params: [] },
    ]);
    expect((await app.close()).rebooked).toBeNull();
  });
});
