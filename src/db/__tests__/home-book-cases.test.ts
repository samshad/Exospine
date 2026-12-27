import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  balanceCorrectionEntry,
  type Book,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  utcMillis,
  validateBook,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { listAccounts } from '../repositories/accounts-repository';
import {
  correctBalanceStatement,
  readCorrection,
} from '../repositories/balance-correction-repository';
import { listBooks, updateBookStatement } from '../repositories/books-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { saveKeys } from '../save/save-keys';
import { RETRY_MS } from '../save/save-tracker';
import { HOME_BOOK_SQL } from '../schema/home-book';
import { migrate } from '../schema/migrate';
import { clearThisDevice } from '../snapshot/clear-device';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import {
  bookRows,
  clearedDevice,
  filledDevice,
  HOME_ROW,
  open,
  restoreWithBooks,
  startOn,
} from './home-book-setup';

const dropHome: Statement = { sql: "DELETE FROM books WHERE id = 'home'" };

/** Home as the app itself can never leave it: renamed, archived and no longer the default. */
const CHANGED_HOME = { name: 'House', is_default: 0, is_archived: 1, updated_at: 9 };
const changeHome: Statement = {
  sql: `UPDATE books SET name = 'House', is_default = 0, is_archived = 1, updated_at = 9
    WHERE id = 'home'`,
};

/** The next start of the same Device. */
const restart = (client: MemoryClient) => open(client.exportImage());

afterEach(() => {
  vi.useRealTimers();
});

describe('the Home Book row (#689)', () => {
  it('is on a new database exactly as before', async () => {
    const client = await createMemoryClient();
    await migrate(client);
    expect(await bookRows(client)).toEqual([HOME_ROW]);
  });

  it('has the id the app looks for', () => {
    expect(HOME_BOOK_SQL).toContain(`SELECT '${HOME_BOOK_ID}',`);
    expect(HOME_BOOK_SQL).toContain(`WHERE id = '${HOME_BOOK_ID}'`);
  });
});

describe('a clear (#689)', () => {
  it('done twice leaves one Home', async () => {
    const { database, client } = await clearedDevice();
    await clearThisDevice(database.tracker);
    expect(await bookRows(client)).toEqual([HOME_ROW]);
  });

  it('refused by storage is tried once, with Home in the same batch', async () => {
    const client = await createMemoryClient();
    const clears: (readonly string[])[] = [];
    const control = { failing: false };
    const database = await startOn({
      ...client,
      transaction: (statements, options) => {
        const sql = statements.map((statement) => statement.sql);
        if (sql.includes('DELETE FROM books')) clears.push(sql);
        // Refused at its last statement, so that SQLite rolls the whole batch back.
        return client.transaction(
          control.failing ? [...statements, { sql: 'DELETE FROM no_such_table' }] : statements,
          options,
        );
      },
    });
    await client.transaction(bookSeed([testBook()]));
    const before = await bookRows(client);

    vi.useFakeTimers();
    control.failing = true;
    await expect(clearThisDevice(database.tracker)).rejects.toBeInstanceOf(StorageError);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(clears).toHaveLength(1);
    expect(await bookRows(client)).toEqual(before);
    expect(await client.query('SELECT key FROM device_preferences')).toEqual([]);

    control.failing = false;
    await clearThisDevice(database.tracker);
    expect(await bookRows(client)).toEqual([HOME_ROW]);
    expect(clears).toHaveLength(2);
    for (const sql of clears) expect(sql).toContain(HOME_BOOK_SQL);
  });

  it('leaves a Cash Account whose balance can be corrected after first run', async () => {
    const { database, client } = await clearedDevice();
    await database.tracker.write(
      saveKeys.preference('first-run'),
      confirmMainCurrencyStatements('CAD' as CurrencyCode, utcMillis(1)),
    );
    const [cash] = await listAccounts(client);
    if (cash === undefined) throw new Error('no Cash Account');
    const entry = balanceCorrectionEntry({
      id: 'fix' as EntryId,
      account: cash,
      direction: 'inflow',
      amount: 500 as MinorUnits,
      occurredOn: '2026-12-12' as CivilDate,
      title: '',
      now: utcMillis(2),
    });
    expect(entry.bookId).toBe(HOME_BOOK_ID);

    await database.tracker.write(saveKeys.entry(entry.id), [correctBalanceStatement(entry, 0)]);

    expect(await readCorrection(client, entry)).toMatchObject({ kind: 'saved' });
  });
});

describe('a Restore (#689)', () => {
  it('of a file with Home has that Home once', async () => {
    const device = await filledDevice();
    const before = await bookRows(device.client);

    const restored = await restoreWithBooks(device, (books) => books);

    expect(restored.ok).toBe(true);
    expect(await bookRows(device.client)).toEqual(before);
  });

  it('keeps a renamed and archived Home exactly as the file has it', async () => {
    const device = await filledDevice();

    const restored = await restoreWithBooks(device, (books) =>
      books.map((book) => (book.id === 'home' ? { ...book, ...CHANGED_HOME } : book)),
    );

    expect(restored.ok).toBe(true);
    expect(await bookRows(device.client)).toContainEqual({ ...HOME_ROW, ...CHANGED_HOME });
    expect(await bookRows(device.client)).toHaveLength(2);
  });

  it('on a Device without Home brings it', async () => {
    const device = await filledDevice();
    const lost = await open(device.client.exportImage());
    await lost.client.transaction([dropHome]);

    const restored = await restoreWithBooks(
      device,
      (books) => books.filter((book) => book.id !== 'home'),
      lost.database,
    );

    expect(restored.ok).toBe(true);
    expect(await bookRows(lost.client)).toHaveLength(2);
    expect(await bookRows(lost.client)).toContainEqual(HOME_ROW);
  });
});

describe('a start (#689)', () => {
  it('changes no Book on a healthy Device', async () => {
    const { client } = await filledDevice();
    const before = await bookRows(client);
    expect(await bookRows((await restart(client)).client)).toEqual(before);
  });

  it('done twice after Home was lost leaves one Home', async () => {
    const { client } = await clearedDevice();
    await client.transaction([dropHome]);
    const once = await restart(client);
    expect(await bookRows((await restart(once.client)).client)).toEqual([HOME_ROW]);
  });

  it('leaves a changed Home as it is', async () => {
    const { client } = await clearedDevice();
    await client.transaction([changeHome]);
    expect(await bookRows((await restart(client)).client)).toEqual([
      { ...HOME_ROW, ...CHANGED_HOME },
    ]);
  });

  it('keeps a business Book named Home beside the one it brings back', async () => {
    const { client } = await clearedDevice();
    const own = testBook({ id: 'own' as Book['id'], name: 'Home' });
    await client.transaction([dropHome, ...bookSeed([own])]);
    const [mine] = await bookRows(client);

    const again = await restart(client);

    expect(await bookRows(again.client)).toEqual([HOME_ROW, mine]);
    const books = await listBooks(again.client);
    const draft = { name: 'My studio', colour: null };
    expect(validateBook(draft, books, own.id).ok).toBe(true);
    await again.database.tracker.write(saveKeys.preference('book'), [
      updateBookStatement({ ...own, name: draft.name }, utcMillis(3)),
    ]);
    const names = (await listBooks(again.client)).map((book) => book.name).sort();
    expect(names).toEqual(['Home', 'My studio']);
  });
});
