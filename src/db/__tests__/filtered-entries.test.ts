// @vitest-environment node
import {
  type Account,
  type AccountId,
  type Budget,
  type BudgetId,
  type GoalId,
  type LoanId,
  amountBounds,
  type BookScope,
  type Category,
  type CategoryId,
  type CivilDate,
  createCurrencyRegistry,
  type CurrencyCode,
  type CurrencyInfo,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  entryMatchesFilter,
  filteredTotals,
  matchKeys,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  parseSearch,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { ENTRY_PAGE_SIZE } from '../repositories/entries-repository';
import {
  currenciesInUse,
  listFilteredKeys,
  listFilteredPage,
} from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { getSelectionRows } from '../repositories/selection-rows';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import { migrate } from '../schema/migrate';
import { entrySeed } from '../testing/seeds';
import { testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const made = createCurrencyRegistry();
if (!made.ok) throw new Error('registry');
const registry = made.value;
const info = (c: CurrencyCode): CurrencyInfo => {
  const found = registry.find(c);
  if (!found.ok) throw new Error('currency');
  return found.value;
};
const CAD = 'CAD' as CurrencyCode;
const JPY = 'JPY' as CurrencyCode;
const eid = (s: string) => s as EntryId;
const aid = (s: string) => s as AccountId;
const cid = (s: string) => s as CategoryId;
const day = (s: string) => s as CivilDate;
const minor = (n: number) => n as MinorUnits;
const BIZ = 'biz' as Entry['bookId'];

const accounts: Account[] = [
  ['cash', 'Cash', 'CAD'],
  ['chq', 'Chequing', 'CAD'],
  ['yen', 'Café Yen', 'JPY'],
].map(([id, name, currency]) => ({
  id: aid(id ?? ''),
  name: name ?? '',
  type: 'cash',
  last4: null,
  currency: (currency ?? 'CAD') as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
}));
const cat = (
  id: string,
  name: string,
  kind: 'income' | 'expense',
  parentId: string | null = null,
): Category => ({
  id: cid(id),
  name,
  kind,
  parentId: parentId === null ? null : cid(parentId),
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
});
const categories: Category[] = [
  cat('groc', 'Groceries', 'expense'),
  cat('fruit', 'Fruit', 'expense', 'groc'),
  cat('pay', 'Salary', 'income'),
  cat('fun', 'Fun', 'expense'),
];

function e(id: string, over: Partial<Entry>): Entry {
  return testEntry({ id: eid(id), accountId: aid('cash'), ...over });
}
function ledger(): Entry[] {
  return [
    e('e01', {
      title: 'Costco',
      note: 'bulk',
      categoryId: cid('groc'),
      subcategoryId: cid('fruit'),
      amount: minor(1250),
      occurredOn: day('2026-03-10'),
    }),
    e('e02', {
      title: 'Corner',
      categoryId: cid('groc'),
      amount: minor(12500),
      occurredOn: day('2026-03-11'),
    }),
    e('e03', {
      title: 'Café au lait',
      categoryId: cid('fun'),
      amount: minor(450),
      occurredOn: day('2026-03-12'),
      accountId: aid('chq'),
    }),
    e('e04', {
      title: 'Pay',
      categoryId: cid('pay'),
      direction: 'inflow',
      amount: minor(300000),
      occurredOn: day('2026-04-01'),
      bookId: BIZ,
    }),
    e('e05', {
      title: 'Ramen',
      categoryId: cid('fun'),
      amount: minor(5000),
      currency: JPY,
      accountId: aid('yen'),
      occurredOn: day('2026-04-02'),
    }),
    e('e06', {
      title: 'Refund',
      categoryId: cid('groc'),
      direction: 'inflow',
      amount: minor(300),
      occurredOn: day('2026-04-03'),
    }),
    e('e07', { title: '', categoryId: null, amount: minor(5000), occurredOn: day('2026-04-03') }),
    e('t1o', {
      kind: 'transfer',
      categoryId: null,
      direction: 'outflow',
      transferGroup: 'g1',
      amount: minor(2000),
      occurredOn: day('2026-04-04'),
      accountId: aid('cash'),
      title: 'Move',
    }),
    e('t1i', {
      kind: 'transfer',
      categoryId: null,
      direction: 'inflow',
      transferGroup: 'g1',
      amount: minor(2000),
      occurredOn: day('2026-04-04'),
      accountId: aid('chq'),
      title: 'Move',
    }),
    e('bc1', {
      kind: 'balance-correction',
      categoryId: null,
      direction: 'inflow',
      amount: minor(100),
      occurredOn: day('2026-04-05'),
    }),
  ];
}

async function open(entries: readonly Entry[]): Promise<void> {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...accounts.map((a) => ({
      sql: `INSERT INTO accounts (id, name, account_type, currency, created_at, updated_at) VALUES (?, ?, 'cash', ?, 0, 0)`,
      params: [a.id, a.name, a.currency],
    })),
    ...categories.map((c) => ({
      sql: `INSERT INTO categories (id, name, kind, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)`,
      params: [c.id, c.name, c.kind, c.parentId],
    })),
    ...entrySeed(entries),
  ]);
}

const filter = (over: Partial<EntryFilter>): EntryFilter => ({ ...EMPTY_FILTER, ...over });

async function sqlIds(
  f: EntryFilter,
  scope: BookScope = { kind: 'all' },
  budgets: readonly Budget[] = [],
): Promise<string[]> {
  const ctx: FilterSqlContext = { scope, budgets, info, currencies: await currenciesInUse(client) };
  const out: string[] = [];
  let cursor = null as Awaited<ReturnType<typeof listFilteredPage>>['next'];
  do {
    const page = await listFilteredPage(client, f, ctx, cursor);
    out.push(...page.entries.map((x) => x.id));
    cursor = page.next;
  } while (cursor !== null);
  return out;
}

function refIds(
  entries: readonly Entry[],
  f: EntryFilter,
  scope: BookScope,
  budgets: readonly Budget[] = [],
): string[] {
  const ctx = {
    accounts: new Map(accounts.map((a) => [a.id, a])),
    categories: new Map(categories.map((c) => [c.id, c])),
    scope,
    budgets,
    terms: parseSearch(f.search, DEFAULT_MARKS),
    bounds: amountBounds(f.minAmount, f.maxAmount, [CAD, JPY], info),
    info,
    partner: (x: Entry) =>
      x.transferGroup === null
        ? null
        : (entries.find((o) => o.transferGroup === x.transferGroup && o.id !== x.id) ?? null),
  };
  return entries.filter((x) => entryMatchesFilter(x, f, ctx)).map((x) => x.id);
}

const cases: [string, Partial<EntryFilter>, BookScope?][] = [
  ['empty', {}],
  ['search title', { search: 'costco' }],
  ['search note', { search: 'bulk' }],
  ['search account', { search: 'chequing' }],
  ['search category', { search: 'groceries' }],
  ['search subcategory', { search: 'fruit' }],
  ['search accented', { search: 'cafe' }],
  ['search accent typed', { search: 'CAFÉ' }],
  ['search AND', { search: 'costco bulk' }],
  ['search OR', { search: 'costco OR ramen' }],
  ['search amount', { search: '12.50' }],
  ['search amount whole', { search: '12' }],
  ['search date', { search: '2026-03-10' }],
  ['search year', { search: '2026' }],
  ['search transfer by partner account', { search: 'chequing move' }],
  ['dates', { from: day('2026-03-11'), to: day('2026-04-02') }],
  ['side income', { side: 'income' }],
  ['side expense', { side: 'expense' }],
  ['direction', { directions: ['inflow'] }],
  ['categories', { categoryIds: [cid('groc'), cid('pay')] }],
  ['not these', { categoryIds: [cid('groc')], notTheseCategories: true }],
  ['subcategory', { categoryIds: [cid('groc')], subcategoryIds: [cid('fruit')] }],
  ['no subcategory', { categoryIds: [cid('groc')], noSubcategory: true }],
  [
    'subcategory ignored with two categories',
    { categoryIds: [cid('groc'), cid('fun')], subcategoryIds: [cid('fruit')] },
  ],
  ['amount bounds', { minAmount: '10', maxAmount: '100' }],
  ['amount min only', { minAmount: '100' }],
  ['accounts', { accountIds: [aid('chq')] }],
  ['types', { types: ['transfer', 'balance-correction'] }],
  ['normal', { types: ['normal'] }],
  ['currency', { currencies: [JPY] }],
  ['book home', {}, { kind: 'one', bookId: HOME_BOOK_ID }],
  ['book biz', {}, { kind: 'one', bookId: BIZ }],
  ['all but home', {}, { kind: 'all-except', bookId: HOME_BOOK_ID }],
];

describe('filterWhere matches entryMatchesFilter', () => {
  it.each(cases)('%s', async (_name, over, scope = { kind: 'all' }) => {
    const entries = ledger();
    await open(entries);
    const f = filter(over);
    expect((await sqlIds(f, scope)).sort()).toEqual(refIds(entries, f, scope).sort());
  });
});

describe('amount bounds read in the person marks', () => {
  it('"50,00" with a comma decimal is 50.00, so it keeps 50.00 and drops 49.99', async () => {
    await open([
      e('low', { amount: minor(4999), categoryId: cid('groc') }),
      e('exact', { amount: minor(5000), categoryId: cid('groc') }),
    ]);
    const ctx: FilterSqlContext = {
      scope: { kind: 'all' },
      budgets: [],
      info,
      currencies: [CAD],
      marks: { decimal: ',', thousands: '.' },
    };
    const page = await listFilteredPage(client, filter({ minAmount: '50,00' }), ctx, null);
    expect(page.entries.map((x) => x.id)).toEqual(['exact']);
  });
});

const bid = (s: string) => s as BudgetId;
const groceries = testBudget({
  id: bid('b-groc'),
  includedCategoryIds: [cid('groc')],
  startDate: day('2026-03-11'),
  endDate: day('2026-04-02'),
});
const funBudget = testBudget({ id: bid('b-fun'), includedCategoryIds: [cid('fun')] });
const yen = testBudget({ id: bid('b-yen'), currency: JPY });
const income = testBudget({ id: bid('b-pay'), side: 'income', bookId: BIZ, currency: CAD });
const BUDGET_LIST = [groceries, funBudget, yen, income];

const budgetCases: [string, Partial<EntryFilter>, BookScope?][] = [
  ['one Budget', { budgetIds: [groceries.id] }],
  ['two Budgets', { budgetIds: [groceries.id, funBudget.id] }],
  ['Budget in another currency', { budgetIds: [yen.id] }],
  ['Budget in another Book', { budgetIds: [income.id] }],
  ['unknown Budget', { budgetIds: [bid('gone')] }],
  ['No budget', { noBudget: true }],
  ['Budget and No budget', { budgetIds: [groceries.id], noBudget: true }],
  [
    'Budget with Dates',
    { budgetIds: [funBudget.id], from: day('2026-03-12'), to: day('2026-04-01') },
  ],
  ['Budget with a Book scope', { budgetIds: [funBudget.id] }, { kind: 'one', bookId: BIZ }],
];

describe('the Budget filter: SQL matches entryMatchesFilter', () => {
  it.each(budgetCases)('%s', async (_name, over, scope = { kind: 'all' }) => {
    const entries = ledger();
    await open(entries);
    const f = filter(over);
    const sql = (await sqlIds(f, scope, BUDGET_LIST)).sort();
    expect(sql).toEqual(refIds(entries, f, scope, BUDGET_LIST).sort());
  });

  it('is not vacuous: a Budget keeps its span, "No budget" keeps the rest', async () => {
    await open(ledger());
    expect(
      (await sqlIds(filter({ budgetIds: [groceries.id] }), { kind: 'all' }, BUDGET_LIST)).sort(),
    ).toEqual(['e02']);
    const none = await sqlIds(filter({ noBudget: true }), { kind: 'all' }, BUDGET_LIST);
    expect(none).toContain('e01');
    expect(none).toContain('t1o');
    expect(none).toContain('e06');
    expect(none).not.toContain('e02');
    expect(none).not.toContain('e05');
  });

  it('pins the SQL side alone: several Budgets, Dates and a Book scope', async () => {
    await open(ledger());
    const ids = async (over: Partial<EntryFilter>, scope: BookScope = { kind: 'all' }) =>
      (await sqlIds(filter(over), scope, BUDGET_LIST)).sort();
    expect(await ids({ budgetIds: [groceries.id, funBudget.id] })).toEqual(['e02', 'e03']);
    expect(
      await ids({ budgetIds: [funBudget.id], from: day('2026-03-13'), to: day('2026-04-01') }),
    ).toEqual([]);
    expect(await ids({ budgetIds: [funBudget.id] }, { kind: 'one', bookId: BIZ })).toEqual([]);
    expect(await ids({ budgetIds: [income.id] })).toEqual(['e04']);
  });
});

function linked(): Entry[] {
  const rows = ledger();
  const link = (id: string, over: Partial<Entry>) =>
    rows.splice(
      rows.findIndex((x) => x.id === id),
      1,
      e(id, over),
    );
  link('e01', { goalId: 'g1', categoryId: cid('groc') });
  link('e02', { goalId: 'g2', loanId: 'l1', categoryId: cid('groc') });
  link('e03', { loanId: 'l1', kind: 'loan-payment', categoryId: cid('fun') });
  link('e04', { loanId: 'l2', kind: 'loan-forgiveness', bookId: BIZ });
  link('e05', { kind: 'loan-principal', loanId: 'l1', currency: JPY, accountId: aid('yen') });
  return rows;
}

const linkCases: [string, Partial<EntryFilter>, BookScope?][] = [
  ['one Goal', { goalIds: ['g1' as GoalId] }],
  ['two Goals', { goalIds: ['g1' as GoalId, 'g2' as GoalId] }],
  ['unknown Goal', { goalIds: ['gone' as GoalId] }],
  ['No goal', { noGoal: true }],
  ['Goal and No goal', { goalIds: ['g1' as GoalId], noGoal: true }],
  ['one Loan', { loanIds: ['l1' as LoanId] }],
  ['No loan', { noLoan: true }],
  ['Loan and No loan', { loanIds: ['l2' as LoanId], noLoan: true }],
  ['Goal and Loan', { goalIds: ['g2' as GoalId], loanIds: ['l1' as LoanId] }],
  ['Goal with No loan', { goalIds: ['g1' as GoalId], noLoan: true }],
  ['type Loan', { types: ['loan'] }],
  ['type Loan and Transfer', { types: ['loan', 'transfer'] }],
  ['type Normal', { types: ['normal'] }],
  ['Loan with a Book scope', { loanIds: ['l2' as LoanId] }, { kind: 'one', bookId: BIZ }],
];

describe('the Goal, Loan and Loan type filters: SQL matches entryMatchesFilter', () => {
  it.each(linkCases)('%s', async (_name, over, scope = { kind: 'all' }) => {
    const entries = linked();
    await open(entries);
    const f = filter(over);
    expect((await sqlIds(f, scope)).sort()).toEqual(refIds(entries, f, scope).sort());
  });

  it('pins the SQL side alone, so a parity of two empty answers cannot pass', async () => {
    await open(linked());
    const ids = async (over: Partial<EntryFilter>) => (await sqlIds(filter(over))).sort();
    expect(await ids({ goalIds: ['g1' as GoalId] })).toEqual(['e01']);
    expect(await ids({ loanIds: ['l1' as LoanId] })).toEqual(['e02', 'e03', 'e05']);
    expect(await ids({ types: ['loan'] })).toEqual(['e03', 'e04', 'e05']);
    expect(await ids({ noLoan: true, noGoal: true })).not.toContain('e02');
    expect(await ids({ goalIds: ['g1' as GoalId], noLoan: true })).toEqual(['e01']);
  });
});

describe('search', () => {
  it('"12.50" finds $12.50 and not $125.00', async () => {
    await open(ledger());
    const ids = await sqlIds(filter({ search: '12.50' }));
    expect(ids).toContain('e01');
    expect(ids).not.toContain('e02');
  });

  it('a Transfer matched by one half comes back as both halves (D9)', async () => {
    await open(ledger());
    const ids = await sqlIds(filter({ search: 'chequing move' }));
    expect(ids).toEqual(expect.arrayContaining(['t1o', 't1i']));
  });

  it('From and To are inclusive', async () => {
    await open(ledger());
    const ids = await sqlIds(filter({ from: day('2026-03-10'), to: day('2026-03-12') }));
    expect(ids.sort()).toEqual(['e01', 'e02', 'e03']);
  });
});

describe('sorts', () => {
  it('Largest and Smallest use real value (¥5,000 above $50.00)', async () => {
    await open([
      e('big', { amount: minor(5000), currency: JPY, accountId: aid('yen') }),
      e('small', { amount: minor(5000), currency: CAD }),
    ]);
    expect(await sqlIds(filter({ sort: 'largest' }))).toEqual(['big', 'small']);
    expect(await sqlIds(filter({ sort: 'smallest' }))).toEqual(['small', 'big']);
  });

  it('Title A-Z puts empty titles last', async () => {
    await open(ledger());
    const ids = await sqlIds(filter({ sort: 'title', types: ['normal'] }));
    expect(ids.at(-1)).toBe('e07');
    expect(ids[0]).toBe('e03');
  });

  it('Oldest reverses Newest', async () => {
    await open(ledger());
    const newest = await sqlIds(filter({ sort: 'newest' }));
    expect(await sqlIds(filter({ sort: 'oldest' }))).toEqual([...newest].reverse());
  });
});

describe('paging', () => {
  const many = (): Entry[] =>
    Array.from({ length: 450 }, (_, i) =>
      e(`m${String(i).padStart(3, '0')}`, {
        title: `T${String(i % 7)}`,
        amount: minor((i % 9) * 100),
        occurredOn: day(`2026-01-${String((i % 28) + 1).padStart(2, '0')}`),
        createdAt: (1000 + (i % 5)) as never,
      }),
    );

  it.each(['newest', 'oldest', 'largest', 'smallest', 'title'] as const)(
    '%s: pages of 200 with no gap or repeat',
    async (sort) => {
      const entries = many();
      await open(entries);
      const ctx: FilterSqlContext = {
        scope: { kind: 'all' },
        budgets: [],
        info,
        currencies: [CAD],
      };
      const first = await listFilteredPage(client, filter({ sort }), ctx, null);
      expect(first.entries).toHaveLength(ENTRY_PAGE_SIZE);
      const ids = await sqlIds(filter({ sort }));
      expect(new Set(ids).size).toBe(450);
    },
  );

  it('never splits a Transfer pair at the page end', async () => {
    const entries = many().slice(0, 198);
    const pair = ['a', 'b'].map((s, i) =>
      e(`z${s}`, {
        kind: 'transfer',
        categoryId: null,
        transferGroup: 'gg',
        direction: i === 0 ? 'outflow' : 'inflow',
        accountId: aid(i === 0 ? 'cash' : 'chq'),
        occurredOn: day('2025-01-01'),
        createdAt: 1 as never,
      }),
    );
    // 198 + 2 older halves + 1 filler: the pair sits at rows 199-200 and 201 is the partner case below.
    const all = [...entries, e('y0', { occurredOn: day('2025-06-01') }), ...pair];
    await open(all);
    const ctx: FilterSqlContext = { scope: { kind: 'all' }, budgets: [], info, currencies: [CAD] };
    const page = await listFilteredPage(client, filter({}), ctx, null);
    const inPage = page.entries.map((x) => x.id);
    expect(inPage).toEqual(expect.arrayContaining(['za', 'zb']));
    const rest =
      page.next === null
        ? []
        : (await listFilteredPage(client, filter({}), ctx, page.next)).entries;
    expect(new Set([...inPage, ...rest.map((x) => x.id)]).size).toBe(all.length);
  });

  it('still pages on after taking a pair that ends the page', async () => {
    const pair = ['a', 'b'].map((s, i) =>
      e(`z${s}`, {
        kind: 'transfer',
        categoryId: null,
        transferGroup: 'gg',
        direction: i === 0 ? 'outflow' : 'inflow',
        accountId: aid(i === 0 ? 'cash' : 'chq'),
        occurredOn: day('2025-01-01'),
        createdAt: 1 as never,
      }),
    );
    // 199 newer rows, the pair at rows 200-201, then one older row for page 2.
    const all = [...many().slice(0, 199), ...pair, e('old', { occurredOn: day('2024-01-01') })];
    await open(all);
    const ctx: FilterSqlContext = { scope: { kind: 'all' }, budgets: [], info, currencies: [CAD] };
    const page = await listFilteredPage(client, filter({}), ctx, null);
    expect(page.entries).toHaveLength(ENTRY_PAGE_SIZE + 1);
    expect(page.entries.slice(-2).map((x) => x.id)).toEqual(expect.arrayContaining(['za', 'zb']));
    expect(page.next).not.toBeNull();
    expect(await sqlIds(filter({}))).toHaveLength(all.length);
  });
});

describe('fold', () => {
  it('gives NULL for NULL and folds text', async () => {
    await open([]);
    const rows = await client.query<{ a: string | null; b: string | null }>(
      "SELECT fold(NULL) AS a, fold('Café') AS b",
    );
    expect(rows[0]).toEqual({ a: null, b: 'cafe' });
  });
});

async function context(scope: BookScope = { kind: 'all' }): Promise<FilterSqlContext> {
  return { scope, budgets: [], info, currencies: await currenciesInUse(client) };
}

describe('select-all keys', () => {
  it('lists every match, loaded or not, with Transfer groups', async () => {
    const many = Array.from({ length: 450 }, (_, i) =>
      e(`m${String(i).padStart(3, '0')}`, { title: i % 2 === 0 ? 'even' : 'odd' }),
    );
    await open([...many, ...ledger().filter((x) => x.transferGroup !== null)]);
    const keys = await listFilteredKeys(client, filter({}), await context());
    expect(keys).toHaveLength(452);
    const matched = await listFilteredKeys(client, filter({ search: 'even' }), await context());
    expect(matched).toHaveLength(225);
    expect(matched.every((k) => k.transferGroup === null)).toBe(true);
    expect(matchKeys(keys).filter((k) => k === 'transfer:g1')).toHaveLength(1);
    expect(matchKeys(keys)).toHaveLength(451);
  });

  it('gives one half of a Transfer when only that half matches', async () => {
    await open(ledger());
    const keys = await listFilteredKeys(
      client,
      filter({ accountIds: [aid('chq')] }),
      await context(),
    );
    expect(keys.filter((k) => k.transferGroup === 'g1').map((k) => k.id)).toEqual(['t1i']);
    expect(matchKeys(keys.filter((k) => k.transferGroup === 'g1'))).toEqual(['transfer:g1']);
  });
});

describe('filtered totals', () => {
  it('match the sums made by hand, Refunds netted and Corrections apart', async () => {
    await open(ledger());
    const groups = await filteredTotalGroups(client, filter({}), await context());
    const totals = filteredTotals(groups);
    expect(totals.find((t) => t.currency === CAD)).toEqual({
      currency: CAD,
      income: 300000,
      expense: 1250 + 12500 + 450 - 300,
      net: 300000 - (1250 + 12500 + 450 - 300),
      correctionsIn: 100,
      correctionsOut: 0,
    });
    expect(totals.find((t) => t.currency === JPY)?.expense).toBe(5000);
  });

  it('follow the filter and the Book scope', async () => {
    await open(ledger());
    const f = filter({ categoryIds: [cid('groc')] });
    const totals = filteredTotals(await filteredTotalGroups(client, f, await context()));
    expect(totals).toHaveLength(1);
    expect(totals[0]?.expense).toBe(1250 + 12500 - 300);
    const biz = await filteredTotalGroups(
      client,
      filter({}),
      await context({ kind: 'one', bookId: BIZ }),
    );
    expect(filteredTotals(biz)[0]?.income).toBe(300000);
  });
});

describe('getSelectionRows', () => {
  it('gives Entries with Account and Category names, both halves for a Transfer key', async () => {
    await open(ledger());
    const rows = await getSelectionRows(client, ['e01', 'transfer:g1', 'e07', 'nope']);
    expect(rows.map((r) => r.entry.id)).toEqual(['e01', 't1o', 't1i', 'e07']);
    expect(rows[0]).toMatchObject({ accountName: 'Cash', categoryName: 'Groceries' });
    expect(rows[1]?.accountName).toBe('Cash');
    expect(rows[2]?.accountName).toBe('Chequing');
    expect(rows[3]?.categoryName).toBeNull();
  });

  it('reads more than 500 keys in chunks', async () => {
    const many = Array.from({ length: 1100 }, (_, i) => e(`m${String(i).padStart(4, '0')}`, {}));
    await open(many);
    const rows = await getSelectionRows(
      client,
      many.map((x) => x.id),
    );
    expect(rows).toHaveLength(1100);
    expect(rows[1099]?.entry.id).toBe('m1099');
  });
});
