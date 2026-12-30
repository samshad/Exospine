import {
  type BookId,
  type CivilDate,
  type CurrencyCode,
  type FiledFigures,
  type MinorUnits,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { createBookStatement, listBooks } from '../repositories/books-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planUnmarkTaxFiling } from '../repositories/tax-filing-unmark-repository';
import { startDatabase } from '../startup/start-database';
import { writeBin } from '../testing/bin-fixture';
import { testBook } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { listTaxFilings, useSaveTaxFiling, useTaxFilings } from '../tax';

const studio = testBook({ id: 'studio' as BookId, name: 'Design Studio' });
const shop = testBook({ id: 'shop' as BookId, name: 'Shop', sortOrder: 2 });

const figures = (collected: number): FiledFigures => [
  {
    currency: 'CAD' as CurrencyCode,
    collected: collected as MinorUnits,
    paid: 0 as MinorUnits,
    income: 120_000 as MinorUnits,
    expenses: 0 as MinorUnits,
  },
];
const FIGURES = figures(12_000);

const stored = testTaxFiling('a', {
  bookId: studio.id,
  note: 'Sent online',
  filedFigures: FIGURES,
});
const another = (id: string, over: Partial<TaxFiling> = {}) =>
  testTaxFiling(id, { bookId: studio.id, ...over });

/** A database with the Books given, whose storage can be told to refuse every write. */
async function open(books = [studio, shop]) {
  const db = await createMemoryClient();
  const storage = { refusing: false };
  const flaky: DbClient = {
    query: (sql, params) => db.query(sql, params),
    transaction: async (statements: readonly Statement[]) => {
      if (storage.refusing) throw new Error('disk full');
      await db.transaction(statements);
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
  await db.transaction(books.map((book) => createBookStatement(book, utcMillis(1))));
  return { database, storage };
}

type Db = Awaited<ReturnType<typeof open>>['database'];

async function openWith(...filings: TaxFiling[]) {
  const opened = await open();
  if (filings.length > 0) await writeBin(opened.database, filings.map(taxFilingStatement));
  return opened;
}

function hooks(database: Db) {
  const { result } = renderHook(() => ({ filings: useTaxFilings(), save: useSaveTaxFiling() }), {
    wrapper: wrapperFor(database),
  });
  return result;
}

type Hooks = ReturnType<typeof hooks>;

const save = (result: Hooks, filing: TaxFiling, isNew = true) =>
  act(() => result.current.save.mutateAsync({ filing, isNew }));

const rows = (database: Db) => listTaxFilings(database.client);
const ids = async (database: Db) => (await rows(database)).map((filing) => filing.id);

const change = (database: Db, sql: string, ...params: string[]) =>
  writeBin(database, [{ sql, params }]);
const removeStudio = (database: Db) =>
  change(database, 'DELETE FROM books WHERE id = ?', studio.id);
const archiveStudio = (database: Db) =>
  change(database, 'UPDATE books SET is_archived = 1 WHERE id = ?', studio.id);

/** Runs `between` after the plan's read and before its write. */
function beforeWrite(database: Db, between: () => Promise<unknown>) {
  const write = database.tracker.write.bind(database.tracker);
  return vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
    // `between` writes through the same tracker, past this one-time stand-in.
    await between();
    return write(key, statements);
  });
}

async function unmark(database: Db) {
  const statements = await planUnmarkTaxFiling(database.client, stored.id, utcMillis(7), 'gone');
  await writeBin(database, statements ?? []);
}

const binIds = async (database: Db) =>
  (await listAllBinItems(database.client)).map((item) => item.id);

describe('saving a new Tax Filing', () => {
  it('stores it as given, its save stamped with the time it was made', async () => {
    const { database } = await openWith();

    expect(await save(hooks(database), stored)).toEqual({ kind: 'saved' });

    const [row] = await rows(database);
    expect(row).toEqual({ ...stored, updatedAt: row?.updatedAt });
    expect(row?.updatedAt).toBeGreaterThan(stored.updatedAt);
  });

  it('gives one row when saved twice with one id, taking the later date and note', async () => {
    const { database } = await openWith();
    const result = hooks(database);
    await save(result, stored);
    const [first] = await rows(database);
    const filedOn = '2026-10-20' as CivilDate;

    expect(await save(result, { ...stored, filedOn, note: 'By post' })).toEqual({ kind: 'saved' });

    const after = await rows(database);
    expect(after).toEqual([{ ...first, filedOn, note: 'By post', updatedAt: after[0]?.updatedAt }]);
    expect(after[0]?.updatedAt).toBeGreaterThan(first?.updatedAt ?? 0);
  });

  it('rejects when the storage fails, and gives one row when saved again (story 71)', async () => {
    const { database, storage } = await openWith();
    const result = hooks(database);
    storage.refusing = true;

    await expect(save(result, stored)).rejects.toThrow();
    expect(await rows(database)).toEqual([]);
    storage.refusing = false;

    expect(await save(result, stored)).toEqual({ kind: 'saved' });
    expect((await rows(database)).map((f) => [f.id, f.filedFigures])).toEqual([['a', FIGURES]]);
    expect(database.tracker.getState().unsavedCount).toBe(0);
    database.tracker.stop();
  });

  it('refuses an equal filing as already-filed, writing nothing (story 74)', async () => {
    const { database } = await openWith(stored);
    const write = vi.spyOn(database.tracker, 'write');

    const other = another('b', { createdAt: utcMillis(2) });
    expect(await save(hooks(database), other)).toEqual({ kind: 'already-filed' });

    expect(write).not.toHaveBeenCalled();
    expect(await rows(database)).toEqual([stored]);
  });

  it.each([
    ['for the same Book', [studio, shop], studio.id, studio.id],
    ['for all business Books', [studio, shop], null, null],
    ['for the only business Book, then for all (U18)', [studio], studio.id, null],
  ])(
    'refuses a second one %s when a kept save lands first (story 74)',
    async (_name, books, first, second) => {
      const { database, storage } = await open(books);
      const business = (await listBooks(database.client)).filter((b) => b.kind === 'business');
      expect(business).toHaveLength(books.length);
      const result = hooks(database);
      storage.refusing = true;
      await expect(save(result, another('a', { bookId: first }))).rejects.toThrow();
      storage.refusing = false;
      const atWrite: string[][] = [];
      // At B's write its plan has read, and A is still only in the tracker.
      beforeWrite(database, async () => atWrite.push(await ids(database)));

      const answer = await save(result, another('b', { bookId: second }));

      expect(atWrite).toEqual([[]]);
      expect(answer).toEqual({ kind: 'already-filed' });
      expect((await rows(database)).map((f) => [f.id, f.bookId])).toEqual([['a', first]]);
      expect(database.tracker.getState().unsavedCount).toBe(0);
      database.tracker.stop();
    },
  );

  const q3 = { periodStart: '2026-07-01' as CivilDate, periodEnd: '2026-09-30' as CivilDate };
  const earlierStart = '2026-04-01' as CivilDate;
  const laterEnd = '2026-12-31' as CivilDate;
  const one = [studio];
  const two = [studio, shop];

  // With one business Book the SQL guard looks for two Book ids, so its `OR` is in play.
  it.each([
    ['with another first day', one, { periodStart: earlierStart }, studio.id],
    ['with another last day', one, { periodEnd: laterEnd }, studio.id],
    ['of other dates', one, { periodStart: earlierStart, periodEnd: q3.periodStart }, studio.id],
    ['with a tax label, of the same dates', one, { taxLabel: 'Levy' }, studio.id],
    ['of another Book', two, {}, shop.id],
    ['of one Book, the new one for all', two, {}, null],
    ['of all Books, the new one for one', two, { bookId: null }, studio.id],
  ])('saves a new one beside a filing %s', async (_name, books, over, bookId) => {
    const { database } = await open(books);
    const beside = another('a', { ...q3, ...over });
    await writeBin(database, [taxFilingStatement(beside)]);

    const answer = await save(hooks(database), another('b', { ...q3, bookId }));

    expect(answer).toEqual({ kind: 'saved' });
    expect((await ids(database)).sort()).toEqual(['a', 'b']);
  });

  it('refuses an archived Book, writing nothing (story 87)', async () => {
    const { database } = await openWith();
    await archiveStudio(database);
    const write = vi.spyOn(database.tracker, 'write');

    expect(await save(hooks(database), stored)).toEqual({ kind: 'book-archived' });

    expect(write).not.toHaveBeenCalled();
    expect(await rows(database)).toEqual([]);
  });

  it('refuses a Book that is gone before the read, writing nothing (U16)', async () => {
    const { database } = await openWith();
    await removeStudio(database);
    const write = vi.spyOn(database.tracker, 'write');

    expect(await save(hooks(database), stored)).toEqual({ kind: 'book-gone' });

    expect(write).not.toHaveBeenCalled();
    expect(await rows(database)).toEqual([]);
  });

  it('stores nothing for a Book removed between the read and the write (U16)', async () => {
    const { database } = await openWith();
    beforeWrite(database, () => removeStudio(database));

    expect(await save(hooks(database), stored)).toEqual({ kind: 'book-gone' });

    expect(await rows(database)).toEqual([]);
  });
});

describe('saving an edited Tax Filing', () => {
  const edited = {
    ...stored,
    filedOn: '2026-10-20' as CivilDate,
    note: 'By post',
    periodStart: '2026-04-01' as CivilDate,
    periodEnd: '2026-06-30' as CivilDate,
    bookId: shop.id,
    taxLabel: 'HST',
  };

  it('changes only the filing date and the note', async () => {
    const { database } = await openWith(stored);

    expect(await save(hooks(database), edited, false)).toEqual({ kind: 'saved' });

    const after = await rows(database);
    expect(after).toEqual([
      { ...stored, filedOn: edited.filedOn, note: 'By post', updatedAt: after[0]?.updatedAt },
    ]);
    expect(after[0]?.updatedAt).toBeGreaterThan(stored.updatedAt);
  });

  it('keeps replaced figures that still wait when a later edit is saved without any', async () => {
    const { database, storage } = await openWith(stored);
    const result = hooks(database);
    const now = figures(13_400);
    storage.refusing = true;
    const replacing = { filing: stored, isNew: false, replaceFigures: now };
    await expect(act(() => result.current.save.mutateAsync(replacing))).rejects.toThrow();
    storage.refusing = false;

    await save(result, { ...stored, note: 'By post' }, false);

    await waitFor(() => {
      expect(database.tracker.getState().unsavedCount).toBe(0);
    });
    const after = (await rows(database)).map((filing) => [filing.note, filing.filedFigures]);
    expect(after).toEqual([['By post', now]]);
    database.tracker.stop();
  });

  it('saves a filing of an archived Book (story 87)', async () => {
    const { database } = await openWith(stored);
    await archiveStudio(database);

    expect(await save(hooks(database), { ...stored, note: 'By post' }, false)).toEqual({
      kind: 'saved',
    });

    expect((await rows(database)).map((filing) => filing.note)).toEqual(['By post']);
  });

  it('saves one of two equal filings', async () => {
    const twin = another('b');
    const { database } = await openWith(stored, twin);

    expect(await save(hooks(database), { ...twin, note: 'Twin' }, false)).toEqual({
      kind: 'saved',
    });

    expect((await rows(database)).map((filing) => [filing.id, filing.note])).toEqual([
      ['a', 'Sent online'],
      ['b', 'Twin'],
    ]);
  });

  it('refuses one unmarked before the read and leaves it in Recently Deleted (U16)', async () => {
    const { database } = await openWith(stored);
    await unmark(database);
    const write = vi.spyOn(database.tracker, 'write');

    expect(await save(hooks(database), edited, false)).toEqual({ kind: 'filing-gone' });

    expect(write).not.toHaveBeenCalled();
    expect(await rows(database)).toEqual([]);
    expect(await binIds(database)).toEqual(['gone:a']);
  });

  it('does not bring back one unmarked between the read and the write (U16)', async () => {
    const { database } = await openWith(stored);
    beforeWrite(database, () => unmark(database));

    expect(await save(hooks(database), edited, false)).toEqual({ kind: 'filing-gone' });

    expect(await rows(database)).toEqual([]);
    expect(await binIds(database)).toEqual(['gone:a']);
  });
});

describe('a save of a Tax Filing and the reads', () => {
  it.each(['FROM tax_filings', 'FROM books'])(
    'rejects and writes nothing when the read %s fails',
    async (from) => {
      const { database } = await openWith();
      const query = database.client.query.bind(database.client);
      const read = vi
        .spyOn(database.client, 'query')
        .mockImplementation((sql, params) =>
          sql.includes(from) ? Promise.reject(new Error('disk I/O error')) : query(sql, params),
        );
      const write = vi.spyOn(database.tracker, 'write');

      await expect(save(hooks(database), stored)).rejects.toThrow('disk I/O error');

      expect(write).not.toHaveBeenCalled();
      read.mockRestore();
      expect(await rows(database)).toEqual([]);
    },
  );

  it('reads the filings again after the save', async () => {
    const { database } = await openWith();
    const result = hooks(database);
    await waitFor(() => {
      expect(result.current.filings.data).toEqual([]);
    });

    await save(result, stored);

    await waitFor(() => {
      expect(result.current.filings.data?.map((filing) => filing.id)).toEqual(['a' as TaxFilingId]);
    });
  });
});
