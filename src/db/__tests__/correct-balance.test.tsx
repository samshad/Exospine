import {
  type Account,
  type AccountId,
  type BookId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { type LateCorrection, useCorrectBalance } from '../hooks/use-correct-balance';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { listAccounts, updateAccountStatement } from '../repositories/accounts-repository';
import { deleteBookStatements } from '../repositories/book-delete-repository';
import { archiveBookStatements } from '../repositories/books-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { failReads } from '../testing/fail-reads';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const CHQ = 'chq' as AccountId;
const SAVINGS = 'sav' as AccountId;
const TODAY = '2026-12-12' as CivilDate;
const FIX = 'fix' as EntryId;
/** SQL only the check after a correction sends. */
const CHECK = 'AS landed';

const spent = (id: string, amount: number, over: Partial<Entry> = {}): Statement =>
  createEntryStatement(
    testEntry({
      id: id as EntryId,
      accountId: CHQ,
      amount: amount as MinorUnits,
      occurredOn: TODAY,
      ...over,
    }),
  );

/** The correction that takes the balance of Chequing on `occurredOn` from `seen` to `counted`. */
const correction = (seen: number, counted: number, occurredOn = TODAY) => ({
  entry: testEntry({
    id: FIX,
    accountId: CHQ,
    kind: 'balance-correction',
    categoryId: null,
    direction: counted > seen ? 'inflow' : 'outflow',
    amount: Math.abs(counted - seen) as MinorUnits,
    occurredOn,
  }),
  seen,
});

let started: Database | null = null;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  started?.tracker.stop();
  started = null;
  vi.useRealTimers();
});

/** 80.00 in Chequing: 100.00 in on 1 Dec, 20.00 out on 10 Dec. `late` is what `onLate` heard. */
async function open() {
  const client: DbClient = await createMemoryClient();
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  const { database } = result;
  started = database;
  const works = client.transaction.bind(client);
  await works([
    accountStatement(testAccount({ id: CHQ })),
    accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
    spent('in', 10000, { direction: 'inflow', occurredOn: '2026-12-01' as CivilDate }),
    spent('out', 2000, { occurredOn: '2026-12-10' as CivilDate }),
  ]);
  const late: LateCorrection[] = [];
  const { result: hook } = renderHook(() => useCorrectBalance((one) => late.push(one)), {
    wrapper: wrapperFor(database),
  });
  const { tracker } = database;
  const press = (input: ReturnType<typeof correction>) => hook.current.mutateAsync(input);
  return {
    client,
    /** What the hooks read through: its `query` was bound at the start, so a fault on `client` misses it. */
    reads: database.client,
    works,
    tracker,
    late,
    refuse: () => {
      client.transaction = () => Promise.reject(new Error('disk full'));
    },
    recover: async () => {
      client.transaction = works;
      await act(() => tracker.flush());
      await act(() => vi.advanceTimersByTimeAsync(0));
    },
    /** The next write lands, but its answer never comes. */
    loseAnswer: () => {
      client.transaction = async (sent) => {
        client.transaction = works;
        await works(sent);
        throw new Error('answer lost');
      };
    },
    press: (input: ReturnType<typeof correction>) => act(() => press(input)),
    pressKept: (input: ReturnType<typeof correction>) =>
      act(() => expect(press(input)).rejects.toThrow('Not saved yet')),
    balance: (date = TODAY) => getAccountBalanceOn(client, CHQ, date),
    written: async () => (await getEntry(client, FIX)) !== null,
  };
}

type App = Awaited<ReturnType<typeof open>>;

describe('a correction on a balance that stands', () => {
  it.each([
    ['up', 9550],
    ['down', 7000],
  ])('%s: written, with the stored balance', async (_, counted) => {
    const app = await open();
    expect(await app.press(correction(8000, counted))).toEqual({ kind: 'saved', balance: counted });
    expect(await app.balance()).toBe(counted);
    expect(app.late).toEqual([]);
  });

  it('on an earlier date: compared with that date, and gives the whole balance back', async () => {
    const app = await open();
    const earlier = '2026-12-05' as CivilDate;
    expect(await app.press(correction(10000, 9000, earlier))).toEqual({
      kind: 'saved',
      balance: 7000,
    });
    expect(await app.balance(earlier)).toBe(9000);
  });

  it('on an Account without Entries', async () => {
    const app = await open();
    const { entry, seen } = correction(0, 500);
    expect(await app.press({ entry: { ...entry, accountId: SAVINGS }, seen })).toEqual({
      kind: 'saved',
      balance: 500,
    });
  });

  it.each<[string, Partial<Entry>, number]>([
    ['on another Account', { accountId: SAVINGS }, 7000],
    ['on a later date', { occurredOn: '2026-12-13' as CivilDate }, 6500],
  ])('another change %s does not hold it back', async (_, over, whole) => {
    const app = await open();
    app.refuse();
    await app.pressKept(correction(8000, 7000));
    await app.works([spent('other', 500, over)]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'saved', balance: whole }]);
    expect(await app.balance()).toBe(7000);
  });
});

describe('a balance that changed before the correction lands', () => {
  it('a Transfer of 10.00 that waited lands first: nothing is written', async () => {
    const app = await open();
    app.refuse();
    const halves = testTransfer('t', CHQ, SAVINGS, {
      amount: 1000 as MinorUnits,
      occurredOn: TODAY,
    });
    await app.tracker.write(saveKeys.entry(halves[0].id), halves.map(createEntryStatement));
    app.client.transaction = app.works;
    expect(await app.press(correction(8000, 7000))).toEqual({
      kind: 'balance-changed',
      balance: 7000,
    });
    expect(await app.balance()).toBe(7000);
    expect(await app.written()).toBe(false);
    // Told here, so it is not counted as lost, and it is never planned again.
    expect(app.tracker.getState().unsavedCount).toBe(0);
    await app.recover();
    expect(await app.balance()).toBe(7000);
  });

  it('kept, then 5.00 spent lands first: 75.00, no correction, told', async () => {
    const app = await open();
    app.refuse();
    await app.pressKept(correction(8000, 7000));
    await app.works([spent('coffee', 500)]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'balance-changed', balance: 7500 }]);
    expect(await app.balance()).toBe(7500);
    expect(await app.written()).toBe(false);
  });

  it('kept, and lands before the 5.00: 65.00 at the end', async () => {
    const app = await open();
    app.refuse();
    await app.pressKept(correction(8000, 7000));
    await app.tracker.write(saveKeys.entry('coffee' as EntryId), [spent('coffee', 500)]);
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['saved']);
    expect(await app.balance()).toBe(6500);
  });
});

describe('an Account that went away before the correction lands', () => {
  it.each([
    ['closed', "UPDATE accounts SET is_closed = 1 WHERE id = 'chq'"],
    ['deleted', "DELETE FROM accounts WHERE id = 'chq'"],
  ])('%s: nothing is written, and it is not called a changed balance', async (_, sql) => {
    const app = await open();
    app.refuse();
    await app.pressKept(correction(8000, 7000));
    await app.works([{ sql }]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'account-unavailable' }]);
    expect(await app.written()).toBe(false);
  });
});

const STUDIO = testBook({ id: 'studio' as BookId });
const NOW = utcMillis(9);
/** The unused Savings counted as 5.00, in the Book Studio. */
const firstCount = () => {
  const { entry, seen } = correction(0, 500);
  return { entry: { ...entry, accountId: SAVINGS, bookId: STUDIO.id }, seen };
};
const savings = (over: Partial<Account>) =>
  updateAccountStatement(testAccount({ id: SAVINGS, name: 'Savings', ...over }), NOW);
const openWithStudio = async () => {
  const app = await open();
  await app.works([...bookSeed([STUDIO]), savings({ defaultBookId: STUDIO.id })]);
  return app;
};

/** What changes under a correction, by the write the app itself sends. */
const CHANGES: [string, readonly Statement[]][] = [
  ['the Currency becomes USD', [savings({ currency: 'USD' as CurrencyCode })]],
  ['the Book is deleted', deleteBookStatements(STUDIO, NOW, 'g')],
  ['the Book is archived', archiveBookStatements(STUDIO.id, NOW)],
];

describe('an Account whose Currency or Book changed before the correction lands', () => {
  it.each(CHANGES)('kept, then %s: nothing is written', async (_, change) => {
    const app = await openWithStudio();
    app.refuse();
    await app.pressKept(firstCount());
    await app.works(change);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'account-changed' }]);
    expect(await app.written()).toBe(false);
  });

  it.each(CHANGES)('%s before the press: nothing is written', async (_, change) => {
    const app = await openWithStudio();
    await app.works(change);
    expect(await app.press(firstCount())).toEqual({ kind: 'account-changed' });
    expect(await app.written()).toBe(false);
  });

  it.each([
    ['Currency', "UPDATE accounts SET currency = 'USD' WHERE id = 'sav'"],
    ['Book', "DELETE FROM books WHERE id = 'studio'"],
  ])('landed, the answer lost, then another %s: saved, once', async (_, sql) => {
    const app = await openWithStudio();
    app.loseAnswer();
    await app.pressKept(firstCount());
    await app.works([{ sql }]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'saved', balance: 500 }]);
  });

  it('closed and the Book gone: the closed Account is told first', async () => {
    const app = await openWithStudio();
    app.refuse();
    await app.pressKept(firstCount());
    await app.works([
      ...deleteBookStatements(STUDIO, NOW, 'g'),
      { sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'sav'" },
    ]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'account-unavailable' }]);
  });
});

describe('an Account edit that waited and lands after its Book went away', () => {
  it.each([
    ['archived', archiveBookStatements(STUDIO.id, NOW)],
    ['deleted', deleteBookStatements(STUDIO, NOW, 'g')],
  ])('%s: refused in the Book the Account names, saved in Home', async (_, change) => {
    const app = await openWithStudio();
    await app.works(change);
    await app.works([savings({ defaultBookId: STUDIO.id })]);
    const stored = (await listAccounts(app.client)).find(({ id }) => id === SAVINGS);
    expect(stored?.defaultBookId).toBeNull();
    const { entry, seen } = firstCount();
    expect(await app.press({ entry, seen })).toEqual({ kind: 'account-changed' });
    const inHome = { entry: { ...entry, bookId: HOME_BOOK_ID }, seen };
    expect(await app.press(inHome)).toEqual({ kind: 'saved', balance: 500 });
  });
});

describe('the same balance changed in other ways', () => {
  it('kept, then another Entry is deleted: no correction', async () => {
    const app = await open();
    app.refuse();
    await app.pressKept(correction(8000, 7000));
    await app.works([{ sql: "DELETE FROM entries WHERE id = 'out'" }]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'balance-changed', balance: 10000 }]);
    expect(await app.written()).toBe(false);
  });

  it('pressed twice with one Entry id: only the first amount is stored', async () => {
    const app = await open();
    app.loseAnswer();
    await app.pressKept(correction(8000, 7000));
    expect(await app.press(correction(8000, 6000))).toEqual({ kind: 'saved', balance: 7000 });
    expect(await app.balance()).toBe(7000);
  });
});

describe('a lost answer', () => {
  const lost = async (): Promise<App> => {
    const app = await open();
    app.loseAnswer();
    await app.pressKept(correction(8000, 7000));
    expect(await app.balance()).toBe(7000);
    return app;
  };

  it('tried again: one correction, saved', async () => {
    const app = await lost();
    await app.recover();
    expect(app.late).toEqual([{ kind: 'saved', balance: 7000 }]);
    expect(await app.balance()).toBe(7000);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });

  it('the correction is deleted before the retry: it stays deleted, and was saved', async () => {
    const app = await lost();
    await app.works([
      { sql: 'DELETE FROM entries WHERE id = ?', params: [FIX] },
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('m', 'entries', ?, 2, 2, 2)`,
        params: [FIX],
      },
    ]);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'saved', balance: 8000 }]);
    expect(await app.written()).toBe(false);
    expect(await app.balance()).toBe(8000);
  });
});

describe('a check that fails three times', () => {
  it('while the person waits: not checked, and never written again', async () => {
    const app = await open();
    failReads(app.reads, CHECK, 3);
    await expect(app.press(correction(8000, 7000))).rejects.toBeInstanceOf(UncheckedSaveError);
    expect(await app.balance()).toBe(7000);
  });

  it('two failures are not told', async () => {
    const app = await open();
    failReads(app.reads, CHECK, 2);
    const query = vi.spyOn(app.reads, 'query');
    expect(await app.press(correction(8000, 7000))).toEqual({ kind: 'saved', balance: 7000 });
    expect(query.mock.calls.filter(([sql]) => sql.includes(CHECK))).toHaveLength(3);
  });

  it('after a kept correction: told once, then what it came to', async () => {
    const app = await open();
    app.refuse();
    await app.pressKept(correction(8000, 7000));
    failReads(app.reads, CHECK, 3);
    await app.recover();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(app.late).toEqual([{ kind: 'unchecked' }]);
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(app.late).toEqual([{ kind: 'unchecked' }, { kind: 'saved', balance: 7000 }]);
  });
});
