/** A real database in memory with `useCategoryHelp` and the app's own writes mounted (#967). */
import { day } from '@/domain/__tests__/standard-entry-fixtures';
import type { BookId, CategoryId, CivilDate, Entry, EntryId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import { useCreateBook } from '../hooks/use-book-writes';
import { useCategoryHelp } from '../hooks/use-category-help';
import { useSaveEntry } from '../hooks/use-entries';
import { newQueryClient } from '../hooks/query-client';
import { startDatabase } from '../startup/start-database';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { failReads } from '../testing/fail-reads';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { openFakeDrive } from '../testing/fake-drive';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed, firstRunSeed } from '../testing/seeds';

export const TODAY: CivilDate = day('2027-01-02');

/** Table names that only the one read of the hook has, found by watching what it sends. */
export const COUNT_READ = 'FROM entries';
export const BOOKS_READ = 'FROM books';

export const WAIT = { timeout: 20_000 };

export const cid = (id: string) => id as CategoryId;

/** A recorded Expense of one Category on one date. */
export const used = (id: string, category: string, date: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    categoryId: cid(category),
    occurredOn: day(date),
    ...over,
  });

export const studio = testBook({ id: 'book-studio' as BookId, name: 'Studio' });

export const archive = (book: BookId): Statement => ({
  sql: 'UPDATE books SET is_archived = 1 WHERE id = ?',
  params: [book],
});

/** The first run, then `entries` and `rest`, already stored before the hook mounts. */
export async function openStored(entries: readonly Entry[] = [], rest: readonly Statement[] = []) {
  let client: MemoryClient | undefined;
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => (client = await createMemoryClient()),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready' || client === undefined) throw new Error('database did not start');
  await client.transaction([...firstRunSeed('CAD' as never), ...entrySeed(entries), ...rest]);
  return result.database;
}

export const storedBooks = (...books: Parameters<typeof bookSeed>[0]) => bookSeed(books);

type Database = Awaited<ReturnType<typeof openStored>>;

/** From now on every read with `match` fails. `failed()` counts them; `restore` ends it. */
export function breakRead(database: Database, match: string) {
  const restore = failReads(database.client, match, 1000);
  const query = database.client.query.bind(database.client);
  let failed = 0;
  database.client.query = (sql, params) => {
    if (sql.includes(match)) failed += 1;
    return query(sql, params);
  };
  return { restore, failed: () => failed };
}

/** Keeps back every read with `match` until `release`. `asked()` counts them. */
export function holdRead(database: Database, match: string) {
  const query = database.client.query.bind(database.client);
  let asked = 0;
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  database.client.query = async (sql, params) => {
    if (sql.includes(match)) {
      asked += 1;
      await gate;
    }
    return query(sql, params);
  };
  const release = () => {
    open();
  };
  return { release, asked: () => asked };
}

export function mount(database: Database) {
  const queryClient = newQueryClient();
  const hook = renderHook(
    () => ({
      read: useCategoryHelp(TODAY),
      save: useSaveEntry(),
      createBook: useCreateBook(),
    }),
    { wrapper: wrapperFor(database, queryClient) },
  );
  const read = () => hook.result.current.read;
  /** Waits for the first answer of both reads, with nothing still on its way. */
  const settled = async () => {
    await waitFor(() => {
      expect(read().ready).toBe(true);
      expect(queryClient.isFetching()).toBe(0);
    }, WAIT);
  };
  const saveEntry = (entry: Entry) =>
    act(() =>
      hook.result.current.save.mutateAsync({ entry, next: [], isNew: true, learned: null }),
    );
  const addBook = () => act(() => hook.result.current.createBook.mutateAsync(studio));
  return { database, queryClient, read, settled, saveEntry, addBook };
}

/** Lets answers that are already on their way reach the screen. */
export const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

/** What the hook says, in a shape that compares as a whole. */
export function seen(read: ReturnType<typeof useCategoryHelp>) {
  const { recent, everUsed, hasBusinessBook } = read.help;
  return {
    ready: read.ready,
    recent: Object.fromEntries([...recent].filter(([, count]) => count !== 0)),
    everUsed: everUsed === null ? null : [...everUsed].sort(),
    hasBusinessBook,
  };
}
