// @vitest-environment node
/** An Entry with an empty Book value is Home, and only a Standard Entry has tax (#737). */
import {
  ALL_BOOKS_SCOPE,
  EMPTY_FILTER,
  ENTRY_KINDS,
  type Entry,
  type EntryFilter,
  type EntryId,
  type EntryKind,
  HOME_BOOK_ID,
  type MinorUnits,
  parseTaxRate,
  entryHasTax,
  preTaxTotals,
  returnGroups,
} from '@/domain';
import { validateRestoredReferences } from '@/domain/snapshot/backup-references';
import { parseRowWithSpec } from '@/domain/snapshot/backup-row-fields';
import { BACKUP_TABLE_SPECS } from '@/domain/snapshot/backup-row-specs';
import { afterEach, beforeEach, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { filterWhere } from '../repositories/entry-filter-sql';
import { rowToEntry, type EntryRow } from '../repositories/entry-row';
import { filteredBreakdownGroups, filteredTotalGroups } from '../repositories/filtered-totals';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { migrate } from '../schema/migrate';
import { categorySeed, entrySeed, testCategory, testEntry } from '../testing';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
const GROCERIES = testCategory({ kind: 'expense' });
const HOME = { kind: 'one', bookId: HOME_BOOK_ID } as const;
const parsed = parseTaxRate('13');
if (!parsed.ok) throw new Error('fixture');
const rate = parsed.value;

const taxed = (id: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    categoryId: GROCERIES.id,
    amount: 11300 as MinorUnits,
    taxRate: rate,
    taxAmount: 1300 as MinorUnits,
    ...over,
  });
const seedEntries = (entries: Entry[]) =>
  client.transaction([...categorySeed([GROCERIES]), ...entrySeed(entries)], { unchecked: true });
const seed = (kind: EntryKind) => seedEntries([taxed('e1', { kind })]);
const emptyBook = () =>
  client.transaction([{ sql: "UPDATE entries SET book_id = '' WHERE id = 'e1'" }]);
const rows = () => client.query<EntryRow>('SELECT * FROM entries');
const listedIds = async (f: EntryFilter, narrowing?: ReportNarrowing) => {
  const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
  const { joins, where } = filterWhere(f, ctx);
  const found = await client.query<{ id: string }>(
    `SELECT e.id FROM entries e ${joins} WHERE ${where.sql} ORDER BY e.id`,
    [...where.params],
  );
  return { ctx, ids: found.map((row) => row.id) };
};

beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
});
afterEach(async () => {
  await client.close();
});

it('a Backup with an empty Book value on an Entry is refused', async () => {
  await seed('standard');
  await emptyBook();
  const row = parseRowWithSpec((await rows())[0], BACKUP_TABLE_SPECS.entries);
  expect(row).toMatchObject({ book_id: '' });
  const data = {
    accounts: [{ id: row?.account_id, default_book_id: null }],
    books: [{ id: 'home' }],
    entries: [row],
    tax_filings: [],
  };
  const checked = validateRestoredReferences(
    data as unknown as Parameters<typeof validateRestoredReferences>[0],
  );
  expect(checked).toMatchObject({ ok: false, error: { code: 'broken-reference' } });
});

it('an empty Book value reads as Home in the list and in the totals', async () => {
  await seed('standard');
  await emptyBook();
  expect((await rows()).map((row) => rowToEntry(row)?.bookId)).toEqual(['home']);
  const home = await sqlContext(client, HOME, undefined);
  const all = await sqlContext(client, ALL_BOOKS_SCOPE, undefined);
  const amounts = {
    totalsHome: (await filteredTotalGroups(client, EMPTY_FILTER, home)).map((g) => g.amount),
    totalsAll: (await filteredTotalGroups(client, EMPTY_FILTER, all)).map((g) => g.amount),
    breakdownAll: (await filteredBreakdownGroups(client, EMPTY_FILTER, all)).map((g) => g.amount),
  };
  expect(amounts).toEqual({ totalsHome: [11300], totalsAll: [11300], breakdownAll: [11300] });
});

it.each([
  'loan-payment',
  'loan-forgiveness',
  'transfer',
  'balance-correction',
  'loan-principal',
] as const)('tax stored on a %s row never counts', async (kind) => {
  await seed(kind);
  const { ctx, ids } = await listedIds({ ...EMPTY_FILTER, taxedOnly: true });
  const plain = { ...ctx, extra: null };
  const groups = await filteredTotalGroups(client, EMPTY_FILTER, plain);
  const breakdown = await filteredBreakdownGroups(client, EMPTY_FILTER, plain);
  const row = (await rows())[0];
  const entry = row === undefined ? null : rowToEntry(row);
  // The Tax Report is right today, whatever is stored.
  expect(returnGroups(breakdown).map((g) => g.tax)).toEqual(kind === 'loan-payment' ? [0] : []);
  const inPreTax = kind === 'loan-payment' || kind === 'loan-forgiveness' ? 11300 : 0;
  expect({
    tax: groups.map((g) => g.tax),
    hasTax: breakdown.map((g) => g.hasTax),
    taxedOnly: ids,
    domain: entry !== null && entryHasTax(entry),
    preTaxExpense: preTaxTotals(groups).map((t) => t.expense),
  }).toEqual({
    tax: [0],
    hasTax: [false],
    taxedOnly: [],
    domain: false,
    // A Transfer and a Loan Principal are in no Expense total at all.
    preTaxExpense: kind === 'transfer' || kind === 'loan-principal' ? [] : [inPreTax],
  });
});

it.each(['taxed only', 'one rate'] as const)(
  'the list and its total agree for %s, whatever the other kinds store',
  async (choice) => {
    await seedEntries([
      taxed('a-standard'),
      taxed('b-refund', {
        direction: 'inflow',
        amount: 2260 as MinorUnits,
        taxAmount: 260 as MinorUnits,
      }),
      taxed('c-transfer', { kind: 'transfer' }),
      taxed('d-correction', { kind: 'balance-correction' }),
      taxed('e-payment', { kind: 'loan-payment' }),
    ]);
    const filter = { ...EMPTY_FILTER, taxedOnly: choice === 'taxed only' };
    const narrowing: ReportNarrowing | undefined =
      choice === 'one rate'
        ? {
            bookIds: null,
            tax: { kind: 'rate', rateText: '13' },
            taxRate: rate,
            kinds: ENTRY_KINDS,
          }
        : undefined;
    const { ctx, ids } = await listedIds(filter, narrowing);
    const groups = await filteredTotalGroups(client, filter, ctx);
    expect(ids).toEqual(['a-standard', 'b-refund']);
    expect(groups.map((g) => [g.kind, g.direction, g.amount, g.tax])).toEqual([
      ['standard', 'outflow', 11300, 1300],
      ['standard', 'inflow', 2260, 260],
    ]);
  },
);
