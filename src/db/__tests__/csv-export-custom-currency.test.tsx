/** #691: the CSV export writes a Custom Currency's money with that currency's own decimals. */
import {
  type AccountId,
  type CurrencyCode,
  EMPTY_FILTER,
  encodeEntriesCsv,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  registryWithFallback,
  utcMillis,
} from '@/domain';
import { buildImportPlan, detectCsvFormat, parseCsvText } from '@/domain/csv';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCsvExport } from '../hooks/use-csv-export';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listAllEntriesForExport } from '../repositories/csv-export-repository';
import { buildCsvImportStatements } from '../repositories/csv-import-repository';
import {
  listCustomCurrencies,
  upsertCustomCurrencyStatement,
} from '../repositories/custom-currency-repository';
import { startDatabase } from '../startup/start-database';
import {
  accountStatement,
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  failReads,
  firstRunSeed,
  fixedOwnership,
  testAccount,
  testEntry,
  wrapperFor,
} from '../testing';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const PTS = 'PTS' as CurrencyCode;
const BTC = 'BTC' as CurrencyCode;
const CAD = 'CAD' as CurrencyCode;
const minor = (n: number) => n as MinorUnits;
const SCOPE = { kind: 'one', bookId: HOME_BOOK_ID } as const;

const SEEDED = [
  testEntry({
    id: 'points' as EntryId,
    accountId: 'pts' as AccountId,
    categoryId: null,
    currency: PTS,
    amount: minor(500),
    taxLabel: 'VAT',
    taxAmount: minor(20),
    taxIsManual: true,
  }),
  testEntry({
    id: 'coins' as EntryId,
    accountId: 'btc' as AccountId,
    categoryId: null,
    currency: BTC,
    amount: minor(123456789),
    taxLabel: 'VAT',
    taxAmount: minor(12345678),
    taxIsManual: true,
  }),
  testEntry({
    id: 'cash-points' as EntryId,
    categoryId: null,
    equivalentAmount: minor(700),
    equivalentCurrency: PTS,
  }),
  testEntry({
    id: 'cash-coins' as EntryId,
    categoryId: null,
    equivalentAmount: minor(100000001),
    equivalentCurrency: BTC,
  }),
];

/** A started database with the Cash Account, a 0 decimal and an 8 decimal Custom Currency. */
async function openApp() {
  const client = await createMemoryClient();
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  await client.transaction([
    ...firstRunSeed(CAD),
    upsertCustomCurrencyStatement(
      { id: 'c-pts', code: PTS, name: 'Points', symbol: '', exponent: 0 },
      utcMillis(1),
    ),
    upsertCustomCurrencyStatement(
      { id: 'c-btc', code: BTC, name: 'Coins', symbol: '', exponent: 8 },
      utcMillis(1),
    ),
  ]);
  const { result } = renderHook(() => useCsvExport(), { wrapper: wrapperFor(started.database) });
  return { client, reader: started.database.client, hook: result };
}

async function openSeeded() {
  const app = await openApp();
  await app.client.transaction([
    accountStatement(testAccount({ id: 'pts' as AccountId, name: 'Points', currency: PTS })),
    accountStatement(testAccount({ id: 'btc' as AccountId, name: 'Coins', currency: BTC })),
    ...entrySeed(SEEDED),
  ]);
  return app;
}

/** The money cells of each row, by Entry id. */
function moneyCells(csv: string) {
  const table = parseCsvText(csv);
  if (!table.ok) throw new Error('unreadable');
  const at = (name: string) => table.value.headers.indexOf(name);
  return Object.fromEntries<(string | undefined)[]>(
    table.value.rows.map((row) => [
      row.cells[at('id')] ?? '',
      ['amount', 'tax_amount', 'pre_tax_amount', 'equivalent_amount'].map(
        (name) => row.cells[at(name)],
      ),
    ]),
  );
}

const WRITTEN = {
  points: ['-500', '20', '-480', ''],
  coins: ['-1.23456789', '0.12345678', '-1.11111111', ''],
  'cash-points': ['-12.00', '', '', '700'],
  'cash-coins': ['-12.00', '', '', '1.00000001'],
};

const stored = (client: Awaited<ReturnType<typeof openApp>>['client']) =>
  client.query(
    `SELECT id, amount, currency, tax_amount, equivalent_amount, equivalent_currency
      FROM entries ORDER BY id`,
  );

describe('the CSV export of Custom Currencies', () => {
  it('writes each currency with its own decimals, in the full export', async () => {
    const { hook } = await openSeeded();
    const { csv } = await hook.current.exportAll();
    expect(moneyCells(csv)).toEqual(WRITTEN);
  });

  it('writes each currency with its own decimals, in the filtered export', async () => {
    const { hook } = await openSeeded();
    const { csv } = await hook.current.exportFiltered(EMPTY_FILTER, SCOPE);
    expect(moneyCells(csv)).toEqual(WRITTEN);
  });

  it('fails when the Custom Currencies cannot be read', async () => {
    const { reader, hook } = await openSeeded();
    failReads(reader, 'FROM custom_currencies');
    await expect(hook.current.exportAll()).rejects.toThrow('read failed');
    // The filtered rows' context reads the list first; the second read is the file's own.
    failReads(reader, 'FROM custom_currencies', 1, 1);
    await expect(hook.current.exportFiltered(EMPTY_FILTER, SCOPE)).rejects.toThrow('read failed');
  });

  it('gives the same stored amounts when its file is imported again', async () => {
    const source = await openSeeded();
    const table = parseCsvText((await source.hook.current.exportAll()).csv);
    if (!table.ok) throw new Error('unreadable');

    const { client } = await openApp();
    let seq = 0;
    const plan = buildImportPlan({
      table: table.value,
      format: detectCsvFormat(table.value).format,
      existingBooks: await listBooks(client),
      existingAccounts: await listAccounts(client),
      existingCategories: await listCategories(client),
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: CAD,
      now: utcMillis(9000),
      generateId: () => `gen-${String(++seq)}`,
      registry: registryWithFallback(await listCustomCurrencies(client)),
    });
    expect(plan.skippedRows).toEqual([]);
    await client.transaction(buildCsvImportStatements(plan, utcMillis(9000)));

    const before = await stored(source.client);
    expect(before).toHaveLength(SEEDED.length);
    expect(await stored(client)).toEqual(before);
  });

  it('is unchanged, byte for byte, for built-in currencies', async () => {
    const { client, hook } = await openApp();
    await client.transaction(
      entrySeed([
        testEntry({
          taxLabel: 'HST',
          taxAmount: minor(138),
          taxIsManual: true,
          equivalentAmount: minor(900),
          equivalentCurrency: 'JPY' as CurrencyCode,
        }),
      ]),
    );
    const asBefore = encodeEntriesCsv(await listAllEntriesForExport(client));
    expect((await hook.current.exportAll()).csv).toBe(asBefore);
    expect((await hook.current.exportFiltered(EMPTY_FILTER, SCOPE)).csv).toBe(asBefore);
  });
});
