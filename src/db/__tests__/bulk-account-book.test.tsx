import { type AccountId, type BookId, type Entry, HOME_BOOK_ID, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useBulkEdit, useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const BIZ = 'biz' as BookId;
const SIDE = 'side' as BookId;
const FROM = 'acc-side' as AccountId;
const OPEN = 'acc-open' as AccountId;

/** `Side bank`, whose default Book is Side, holding `ids`, and `Chequing` with `targetDefault`. */
async function open(targetDefault: BookId | null, ...ids: string[]) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const rows = ids.map((id) =>
    testEntry({
      id: id as Entry['id'],
      accountId: FROM,
      bookId: SIDE,
      categoryId: null,
      updatedAt: utcMillis(2000),
    }),
  );
  await writeBin(database, [
    ...bookSeed([
      testBook({ id: BIZ, name: 'Business' }),
      testBook({ id: SIDE, name: 'Side', sortOrder: 2 }),
    ]),
    accountStatement(testAccount({ id: FROM, name: 'Side bank', defaultBookId: SIDE })),
    accountStatement(testAccount({ id: OPEN, name: 'Chequing', defaultBookId: targetDefault })),
    ...rows.map(createEntryStatement),
  ]);
  const wrapper = wrapperFor(database);
  const edit = renderHook(() => useBulkEdit(), { wrapper });
  const undo = renderHook(() => useUndoBulkEdit(), { wrapper });
  return {
    database,
    storage,
    seen: await getSelectionRows(database.client, ids),
    move: edit.result,
    undo: undo.result,
  };
}

const pick = { action: 'account', accountId: OPEN, viewedBookId: null } as const;

const placeOf = async (database: Database, id: string) => {
  const [row] = await database.client.query<{ account_id: string; book_id: string }>(
    'SELECT account_id, book_id FROM entries WHERE id = ?',
    [id],
  );
  return [row?.account_id, row?.book_id];
};

describe('the Book of a bulk Account move (02 §4.2.4)', () => {
  it('puts no row in a default Book archived since the dialog read the rows', async () => {
    const { database, seen, move } = await open(BIZ, 'e1');
    await writeBin(database, [
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [BIZ] },
      { sql: 'UPDATE accounts SET default_book_id = NULL WHERE id = ?', params: [OPEN] },
    ]);

    const outcome = await act(() => move.current.mutateAsync({ rows: seen, pick }));

    expect(outcome.done.entries).toBe(1);
    expect(await placeOf(database, 'e1')).toEqual([OPEN, HOME_BOOK_ID]);
  });

  it('uses the viewed Book when the target has no default', async () => {
    const { database, seen, move } = await open(null, 'e1');

    const outcome = await act(() =>
      move.current.mutateAsync({ rows: seen, pick: { ...pick, viewedBookId: BIZ } }),
    );

    expect(outcome.rebooked).toEqual({ count: 1, bookName: 'Business' });
    expect(await placeOf(database, 'e1')).toEqual([OPEN, BIZ]);
  });

  it('reports no Book change while no Business Book is active', async () => {
    const { database, seen, move } = await open(null, 'e1');
    await writeBin(database, [
      { sql: "UPDATE books SET is_archived = 1 WHERE kind = 'business'", params: [] },
    ]);

    const outcome = await act(() => move.current.mutateAsync({ rows: seen, pick }));

    expect(outcome.rebooked).toBeNull();
    expect(await placeOf(database, 'e1')).toEqual([OPEN, HOME_BOOK_ID]);
  });

  it('leaves Account and Book as they were when the batch fails', async () => {
    const { database, seen, move } = await open(BIZ, 'e1', 'e2');
    await writeBin(database, [
      {
        sql: `CREATE TRIGGER fail_move BEFORE UPDATE ON entries
          WHEN NEW.id = 'e2' BEGIN SELECT RAISE(ABORT, 'forced'); END`,
        params: [],
      },
    ]);

    await act(() => move.current.mutateAsync({ rows: seen, pick }).catch(() => undefined));

    expect(await placeOf(database, 'e1')).toEqual([FROM, SIDE]);
    expect(await placeOf(database, 'e2')).toEqual([FROM, SIDE]);
  });

  it('ends the same when the write landed but its answer was lost, so it is sent again', async () => {
    const { database, storage, seen, move } = await open(BIZ, 'e1');
    const works = storage.transaction.bind(storage);
    storage.transaction = async (statements) => {
      await works(statements);
      throw new Error('answer lost');
    };
    await expect(act(() => move.current.mutateAsync({ rows: seen, pick }))).rejects.toThrow(
      'Not saved yet',
    );
    const stored = () => storage.query('SELECT * FROM entries');
    const landed = await stored();
    expect(await placeOf(database, 'e1')).toEqual([OPEN, BIZ]);
    let sentAgain = 0;
    storage.transaction = (statements) => {
      sentAgain += 1;
      return works(statements);
    };

    await act(() => database.tracker.flush());

    expect(sentAgain).toBe(1);
    expect(await stored()).toEqual(landed);
  });

  it('Undo leaves a row edited since on its new Account and Book', async () => {
    const { database, seen, move, undo } = await open(BIZ, 'e1', 'e2');
    const outcome = await act(() => move.current.mutateAsync({ rows: seen, pick }));
    await writeBin(database, [
      { sql: "UPDATE entries SET updated_at = updated_at + 9000 WHERE id = 'e2'", params: [] },
    ]);
    const { token } = outcome;
    if (token === null) throw new Error('expected a token');

    const undone = await act(() => undo.current.mutateAsync(token));

    expect(undone).toEqual({ restored: 1, left: 1 });
    expect(await placeOf(database, 'e1')).toEqual([FROM, SIDE]);
    expect(await placeOf(database, 'e2')).toEqual([OPEN, BIZ]);
  });
});
