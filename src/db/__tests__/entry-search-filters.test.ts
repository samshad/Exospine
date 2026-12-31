// @vitest-environment node
/** Entries search with the other filters, the five sorts, the page ends, totals and keys. */
import {
  type AccountId,
  buildCurrencyRegistry,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  type EntryId,
  type EntrySort,
  filteredTotals,
  HOME_BOOK_ID,
  type MinorUnits,
  type TaxRate,
  utcMillis,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import {
  currenciesInUse,
  listFilteredKeys,
  listFilteredPage,
} from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

const made = buildCurrencyRegistry();
if (!made.ok) throw new Error('registry');
const info = (code: CurrencyCode): CurrencyInfo => {
  const found = made.value.find(code);
  if (!found.ok) throw new Error('currency');
  return found.value;
};

const cash = 'cash' as AccountId;
const bank = 'bank' as AccountId;
const yen = 'yen' as AccountId;
const dinar = 'dinar' as AccountId;
const groc = 'groc' as CategoryId;
const fruit = 'fruit' as CategoryId;
const fun = 'fun' as CategoryId;
const pay = 'pay' as CategoryId;
const BIZ = 'biz' as Entry['bookId'];
const JPY = 'JPY' as CurrencyCode;
const day = (s: string) => s as CivilDate;
const minor = (n: number) => n as MinorUnits;

const e = (id: string, over: Partial<Entry>) =>
  testEntry({ id: id as EntryId, accountId: cash, categoryId: fun, ...over });

let client: DbClient;
afterEach(async () => {
  await client.close();
});

async function open(entries: readonly Entry[]): Promise<void> {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...(
      [
        [cash, 'Cash', 'CAD'],
        [bank, 'Bank', 'CAD'],
        [yen, 'Purse', 'JPY'],
        [dinar, 'Box', 'BHD'],
      ] as const
    ).map(([id, name, currency]) =>
      accountStatement(testAccount({ id, name, currency: currency as CurrencyCode })),
    ),
    ...categorySeed([
      testCategory({ id: groc, name: 'Groceries' }),
      testCategory({ id: fruit, name: 'Fruit', parentId: groc }),
      testCategory({ id: fun, name: 'Fun' }),
      testCategory({ id: pay, name: 'Salary', kind: 'income' }),
    ]),
    ...entrySeed(entries),
  ]);
}

async function context(over: Partial<FilterSqlContext> = {}): Promise<FilterSqlContext> {
  return {
    scope: { kind: 'all' },
    budgets: [],
    info,
    currencies: await currenciesInUse(client),
    marks: DEFAULT_MARKS,
    ...over,
  };
}

/** The ids of each page, in the order shown. */
async function pages(
  filter: Partial<EntryFilter>,
  over: Partial<FilterSqlContext> = {},
): Promise<string[][]> {
  const ctx = await context(over);
  const out: string[][] = [];
  let cursor = null as Awaited<ReturnType<typeof listFilteredPage>>['next'];
  do {
    const page = await listFilteredPage(client, { ...EMPTY_FILTER, ...filter }, ctx, cursor);
    out.push(page.entries.map((x) => x.id as string));
    cursor = page.next;
  } while (cursor !== null);
  return out;
}
const list = async (filter: Partial<EntryFilter>, over: Partial<FilterSqlContext> = {}) =>
  (await pages(filter, over)).flat();

/** `m*` Entries say "maple" and `p*` say "other"; each pair is alike in all a filter reads. */
function twins(letter: 'm' | 'p', title: string): Entry[] {
  const row = (n: string, over: Partial<Entry>) => e(`${letter}${n}`, { title, ...over });
  return [
    row('1', {
      categoryId: groc,
      subcategoryId: fruit,
      amount: minor(1000),
      occurredOn: day('2026-01-10'),
      taxRate: 13_000 as TaxRate,
      taxAmount: minor(115),
    }),
    row('2', { accountId: bank, amount: minor(5000), occurredOn: day('2026-02-10'), bookId: BIZ }),
    row('3', {
      categoryId: pay,
      direction: 'inflow',
      amount: minor(20000),
      occurredOn: day('2026-03-10'),
    }),
    row('4', {
      accountId: yen,
      currency: JPY,
      categoryId: groc,
      amount: minor(700),
      occurredOn: day('2026-04-10'),
    }),
    row('c', {
      kind: 'balance-correction',
      categoryId: null,
      direction: 'inflow',
      amount: minor(200),
      occurredOn: day('2026-06-10'),
    }),
    ...testTransfer(`${letter}t`, cash, bank, {
      title,
      amount: minor(3000),
      occurredOn: day('2026-05-10'),
    }),
  ];
}

const found = ['m1', 'm2', 'm3', 'm4', 'mc', 'mt-in', 'mt-out'];

type Narrow = [
  name: string,
  filter: Partial<EntryFilter>,
  ids: string[],
  over?: Partial<FilterSqlContext>,
];
const narrowed: Narrow[] = [
  ['date range', { from: day('2026-02-01'), to: day('2026-03-31') }, ['m2', 'm3']],
  [
    'the Home Book',
    {},
    ['m1', 'm3', 'm4', 'mc', 'mt-in', 'mt-out'],
    { scope: { kind: 'one', bookId: HOME_BOOK_ID } },
  ],
  ['another Book', {}, ['m2'], { scope: { kind: 'one', bookId: BIZ } }],
  ['expense side', { side: 'expense' }, ['m1', 'm2', 'm4']],
  ['income side', { side: 'income' }, ['m3']],
  ['direction', { directions: ['inflow'] }, ['m3', 'mc', 'mt-in']],
  ['Category', { categoryIds: [groc] }, ['m1', 'm4']],
  ['Account', { accountIds: [bank] }, ['m2', 'mt-in']],
  ['type Transfer', { types: ['transfer'] }, ['mt-in', 'mt-out']],
  ['type Balance Correction', { types: ['balance-correction'] }, ['mc']],
  ['currency', { currencies: [JPY] }, ['m4']],
  ['amount bounds', { minAmount: '10', maxAmount: '50' }, ['m1', 'm2', 'mt-in', 'mt-out']],
  ['Taxed only', { taxedOnly: true }, ['m1']],
];

describe('search with another filter', () => {
  beforeEach(async () => {
    await open([...twins('m', 'maple'), ...twins('p', 'other')]);
  });

  it('alone finds every maple Entry and no other', async () => {
    expect((await list({ search: 'maple' })).sort()).toEqual(found);
  });

  it.each(narrowed)('%s', async (_name, filter, ids, over = {}) => {
    expect((await list({ ...filter, search: 'maple' }, over)).sort()).toEqual(ids);
    // Not vacuous: without the words the filter also keeps an Entry that only the search drops.
    expect((await list(filter, over)).some((id) => id.startsWith('p'))).toBe(true);
    expect(ids.length).toBeLessThan(found.length);
  });

  it('gives totals of the found Entries only', async () => {
    const totals = async (filter: Partial<EntryFilter>) =>
      filteredTotals(
        await filteredTotalGroups(client, { ...EMPTY_FILTER, ...filter }, await context()),
      ).sort((a, b) => a.currency.localeCompare(b.currency));
    expect(await totals({ search: 'maple' })).toMatchObject([
      {
        currency: 'CAD',
        income: 20000,
        expense: 6000,
        net: 14000,
        correctionsIn: 200,
        correctionsOut: 0,
      },
      { currency: 'JPY', income: 0, expense: 700, net: -700 },
    ]);
    expect(await totals({ search: 'maple', accountIds: [bank] })).toMatchObject([
      { currency: 'CAD', income: 0, expense: 5000, net: -5000, correctionsIn: null },
    ]);
  });

  it('gives "select all" the keys of the found Entries only', async () => {
    const keys = async (filter: Partial<EntryFilter>) =>
      (await listFilteredKeys(client, { ...EMPTY_FILTER, ...filter }, await context()))
        .map((k) => `${k.id} ${k.transferGroup ?? '-'}`)
        .sort();
    expect(await keys({ search: 'maple' })).toEqual([
      'm1 -',
      'm2 -',
      'm3 -',
      'm4 -',
      'mc -',
      'mt-in mt',
      'mt-out mt',
    ]);
    expect(await keys({ search: 'maple', accountIds: [bank] })).toEqual(['m2 -', 'mt-in mt']);
    expect(await keys({ search: 'zzz' })).toEqual([]);
  });
});

const sorted = (id: string, date: string, title: string, over: Partial<Entry>) =>
  e(id, { title, occurredOn: day(date), createdAt: utcMillis(1000), ...over });
const BHD = 'BHD' as CurrencyCode;

const orders: [EntrySort, string[]][] = [
  // Date, then the time of day (timed first), then creation, then ID.
  ['newest', ['s3', 's2', 's4', 's5', 's1', 's7', 's6']],
  ['oldest', ['s6', 's7', 's1', 's5', 's4', 's2', 's3']],
  // Real value (¥30 above 20.00 CAD above 10.000 BHD); equal values newest first.
  ['largest', ['s4', 's7', 's6', 's3', 's5', 's1', 's2']],
  ['smallest', ['s2', 's3', 's5', 's1', 's7', 's6', 's4']],
  // Case does not count, equal titles newest first, no title last.
  ['title', ['s2', 's3', 's1', 's5', 's7', 's6', 's4']],
];

describe('search with each sort', () => {
  it.each(orders)('%s', async (sort, ids) => {
    await open([
      sorted('s1', '2026-03-01', 'maple b', { amount: minor(1000) }),
      sorted('s2', '2026-03-02', 'maple a', { amount: minor(500), timeOfDay: 3600 }),
      sorted('s3', '2026-03-02', 'Maple B', { amount: minor(1000), timeOfDay: 7200 }),
      sorted('s4', '2026-03-02', '', {
        note: 'maple',
        accountId: yen,
        currency: JPY,
        amount: minor(30),
        createdAt: utcMillis(5000),
      }),
      sorted('s5', '2026-03-02', 'maple c', {
        accountId: dinar,
        currency: BHD,
        amount: minor(10000),
        createdAt: utcMillis(2000),
      }),
      sorted('s6', '2026-02-01', 'maple z', { amount: minor(2000) }),
      sorted('s7', '2026-02-01', 'maple z', { amount: minor(2000) }),
      sorted('x1', '2026-03-02', 'other', { amount: minor(1500) }),
    ]);
    expect(await list({ search: 'maple', sort })).toEqual(ids);
  });
});

describe('search across page ends', () => {
  it('shows 450 finds among 900 Entries once each, and no page splits a Transfer', async () => {
    // Found rows 200-201 and 401-402 are Transfers: they sit at the end of the first and of the
    // second page. An Entry that is not found lies between each two finds.
    const pairs = new Map([
      [199, 'ga'],
      [400, 'gb'],
    ]);
    const entries: Entry[] = [];
    const expected: string[] = [];
    let row = 0;
    // Newest first: each new row is made a little earlier than the one before.
    const older = () => utcMillis(10_000 - row++);
    const other = () => e(`x${String(row)}`, { title: 'other', createdAt: older() });
    while (expected.length < 450) {
      const group = pairs.get(expected.length);
      const createdAt = older();
      if (group === undefined) {
        const id = `r${String(row)}`;
        entries.push(e(id, { title: 'maple', createdAt }));
        expected.push(id);
      } else {
        // One half says "maple"; both share the creation time, so they sit side by side.
        const [out, into] = testTransfer(group, cash, bank, { createdAt });
        entries.push({ ...out, title: 'maple' }, into);
        expected.push(`${group}-out`, `${group}-in`);
      }
      entries.push(other());
    }
    while (entries.length < 900) entries.push(other());
    await open(entries);
    const shown = await pages({ search: 'maple' });
    expect(shown.map((page) => page.length)).toEqual([201, 201, 48]);
    expect(shown.flat()).toEqual(expected);
    expect(shown[0]?.slice(-2)).toEqual(['ga-out', 'ga-in']);
    expect(shown[1]?.slice(-2)).toEqual(['gb-out', 'gb-in']);
  });
});
