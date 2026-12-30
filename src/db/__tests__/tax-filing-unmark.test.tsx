import { type BookId, type TaxFiling, type TaxFilingId, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { createBookStatement, listBooks } from '../repositories/books-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planUnmarkTaxFiling } from '../repositories/tax-filing-unmark-repository';
import { saveKeys } from '../save/save-keys';
import { startDatabase } from '../startup/start-database';
import { markerRows, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testBook } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { listTaxFilings, useTaxFilings, useUndoUnmarkTaxFiling, useUnmarkTaxFiling } from '../tax';

const studio = testBook({ id: 'studio' as BookId, name: 'Design Studio' });

/** Every field set, so a lost one shows. */
const full = testTaxFiling('q3', {
  taxLabel: 'HST',
  bookId: studio.id,
  note: 'Sent online',
  createdAt: utcMillis(5),
  updatedAt: utcMillis(6),
});
/** Every nullable field null. */
const bare = testTaxFiling('q3');

async function open(filing: TaxFiling = full) {
  const database = await openBinDatabase();
  await writeBin(database, [createBookStatement(studio, utcMillis(1)), taxFilingStatement(filing)]);
  return database;
}

type Db = Awaited<ReturnType<typeof open>>;

function hooks(database: Db) {
  const { result } = renderHook(
    () => ({
      filings: useTaxFilings(),
      unmark: useUnmarkTaxFiling(),
      undo: useUndoUnmarkTaxFiling(),
    }),
    { wrapper: wrapperFor(database) },
  );
  return result;
}

type Hooks = ReturnType<typeof hooks>;

const unmark = (result: Hooks) =>
  act(() => result.current.unmark.mutateAsync({ taxFilingId: full.id }));

/** Unmarks the filing and gives the bin item id. */
async function unmarked(result: Hooks) {
  const done = await unmark(result);
  if (done.kind !== 'deleted') throw new Error('not unmarked');
  return done.itemId;
}

const undo = (result: Hooks, itemId: string) =>
  act(() => result.current.undo.mutateAsync({ itemId }));

/** What an unmark or its Undo can write. */
const stored = async (database: Db) => ({
  filings: await listTaxFilings(database.client),
  bin: await listAllBinItems(database.client),
  markers: await markerRows(database, 'tax_filings'),
});

describe('unmarking a Tax Filing', () => {
  it.each([
    ['with a label, a Book and a note', full, 'Q3 2026 · Design Studio'],
    ['for all business Books, with no label and no note', bare, 'Q3 2026'],
  ])('bins it and Undo brings it back, %s (story 81)', async (_name, filing, title) => {
    const database = await open(filing);
    const result = hooks(database);

    const itemId = await unmarked(result);

    const after = await stored(database);
    expect(after.filings).toEqual([]);
    expect(after.bin.map((item) => [item.id, item.title])).toEqual([[itemId, title]]);
    expect(after.markers.map((marker) => marker.row_id)).toEqual(['q3']);

    await undo(result, itemId);

    const [back] = await listTaxFilings(database.client);
    expect(back).toEqual({ ...filing, updatedAt: back?.updatedAt });
    expect(back?.updatedAt).toBeGreaterThan(filing.updatedAt);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('reads the filings again after the unmark', async () => {
    const result = hooks(await open());
    await waitFor(() => {
      expect(result.current.filings.data).toHaveLength(1);
    });

    await unmarked(result);

    await waitFor(() => {
      expect(result.current.filings.data).toEqual([]);
    });
  });

  it('reads the filings again after the Undo', async () => {
    const database = await open();
    const itemId = await unmarked(hooks(database));
    const result = hooks(database);
    await waitFor(() => {
      expect(result.current.filings.data).toEqual([]);
    });

    await undo(result, itemId);

    await waitFor(() => {
      expect(result.current.filings.data).toHaveLength(1);
    });
  });

  it('unmarks a filing of an archived Book, named in the title, and brings it back (story 87)', async () => {
    const database = await open();
    await writeBin(database, [
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [studio.id] },
    ]);
    expect((await listBooks(database.client)).find((b) => b.id === studio.id)?.isArchived).toBe(
      true,
    );
    const result = hooks(database);

    const itemId = await unmarked(result);

    expect((await listAllBinItems(database.client)).map((item) => item.title)).toEqual([
      'Q3 2026 · Design Studio',
    ]);
    await undo(result, itemId);
    expect((await listTaxFilings(database.client)).map((filing) => filing.id)).toEqual(['q3']);
  });
});

describe('a filing that is already gone', () => {
  const remove = { sql: 'DELETE FROM tax_filings WHERE id = ?', params: [full.id] };

  it('answers gone and writes nothing when it went before the read', async () => {
    const database = await open();
    await writeBin(database, [remove]);
    const write = vi.spyOn(database.tracker, 'write');

    expect(await unmark(hooks(database))).toEqual({ kind: 'gone' });
    expect(write).not.toHaveBeenCalled();
  });

  it('keeps the first item and marker when another unmark lands between the read and the write', async () => {
    const database = await open();
    const write = database.tracker.write.bind(database.tracker);
    vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
      const first = await planUnmarkTaxFiling(database.client, full.id, utcMillis(7), 'first');
      await write('recently-deleted:test', first ?? []);
      return write(key, statements);
    });

    await unmark(hooks(database));

    const after = await stored(database);
    expect(after.filings).toEqual([]);
    expect(after.bin.map((item) => [item.id, item.deletedAt])).toEqual([['first:q3', 7]]);
    expect(after.markers).toEqual([{ row_id: 'q3', deleted_at: 7 }]);
  });
});

describe('an unmark or an Undo that fails', () => {
  it.each(['FROM tax_filings', 'FROM books'])(
    'rejects with its own message and writes nothing when the read %s fails (story 85)',
    async (from) => {
      const database = await open();
      const query = database.client.query.bind(database.client);
      const read = vi
        .spyOn(database.client, 'query')
        .mockImplementation((sql, params) =>
          sql.includes(from) ? Promise.reject(new Error('disk I/O error')) : query(sql, params),
        );
      const write = vi.spyOn(database.tracker, 'write');

      await expect(unmark(hooks(database))).rejects.toThrow('disk I/O error');

      expect(write).not.toHaveBeenCalled();
      read.mockRestore();
      expect(await stored(database)).toEqual({ filings: [full], bin: [], markers: [] });
    },
  );

  it.each([
    ['the same return was marked again', taxFilingStatement({ ...full, id: 'n' as TaxFilingId })],
    ['the item was deleted forever', { sql: 'DELETE FROM recently_deleted', params: [] }],
  ])('Undo rejects and writes nothing when %s', async (_name, change) => {
    const database = await open();
    const result = hooks(database);
    const itemId = await unmarked(result);
    await writeBin(database, [change]);
    const before = await stored(database);
    const write = vi.spyOn(database.tracker, 'write');

    await expect(undo(result, itemId)).rejects.toThrow();

    expect(write).not.toHaveBeenCalled();
    expect(await stored(database)).toEqual(before);
  });
});

describe('the unmark save key', () => {
  it('never replaces an unsaved edit of the same filing', async () => {
    const db = await createMemoryClient();
    const edit = [{ sql: "UPDATE tax_filings SET note = 'edited' WHERE id = ?", params: ['q3'] }];
    let refusing = true;
    const saved: (readonly Statement[])[] = [];
    // The storage refuses the edit while `refusing` is on, so it waits in the tracker.
    const flaky: DbClient = {
      query: (sql, params) => db.query(sql, params),
      transaction: async (statements) => {
        if (refusing && statements === edit) throw new Error('disk full');
        await db.transaction(statements);
        saved.push(statements);
      },
      close: () => db.close(),
    };
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(flaky),
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    const { database } = started;
    await db.transaction([createBookStatement(studio, utcMillis(1)), taxFilingStatement(full)]);
    await database.tracker.write(saveKeys.taxFiling(full.id), edit);

    await unmarked(hooks(database));

    expect(database.tracker.getState().unsavedCount).toBe(1);
    refusing = false;
    await database.tracker.flush();
    expect(saved.at(-1)).toBe(edit);
    database.tracker.stop();
  });
});
