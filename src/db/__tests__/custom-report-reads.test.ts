// @vitest-environment node
import {
  type AccountId,
  DEFAULT_ACCOUNT_ID,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  EMPTY_REPORT_FILTER,
  type LoanId,
  type MinorUnits,
  type NumberMarks,
  type Period,
  type ReportFilter,
  type TaxRate,
  BREAKDOWN_KEYS,
  type BreakdownKey,
  type BreakdownTotalsGroup,
  breakdownBlocks,
  HOME_BOOK_ID,
  incomeExpenseTotals,
  periodOf,
  parseTaxRate,
  reportEntryMatches,
  reportTotals,
  toEntryFilter,
  toCountableEntry,
  utcMillis,
  withTaxSetting,
  currencyInfoFor,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listFilteredEntriesForExport } from '../repositories/csv-export-repository';
import { listFilteredKeys, listFilteredPage } from '../repositories/filtered-entries';
import {
  filteredBreakdownGroups,
  filteredDayTotalGroups,
  filteredMonthTotalGroups,
  filteredTotalGroups,
  firstPostedOn,
  postedSpan,
} from '../repositories/filtered-totals';
import { reportNarrowing } from '../repositories/report-narrowing-sql';
import { setFormattingSettingsStatements } from '../repositories/settings-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const day = (s: string) => s as CivilDate;
const money = (n: number) => n as MinorUnits;
const bid = (s: string) => s as BookId;
const USD = 'USD' as CurrencyCode;
const COMMA: NumberMarks = { decimal: ',', thousands: '.' };
const PERIOD: Period = { kind: 'custom', from: day('2026-03-01'), to: day('2026-03-31') };
const SALARY = 'cat-salary' as CategoryId;
const SUB = 'cat-bread' as CategoryId;
const FUEL = 'cat-fuel' as CategoryId;
const LOAN = testLoan({ id: 'loan-1' as LoanId });

const rateOf = (text: string): TaxRate => {
  const read = parseTaxRate(text, COMMA);
  if (!read.ok) throw new Error(`bad rate ${text}`);
  return read.value;
};
const R0 = rateOf('0');
const R13 = rateOf('13');

const inMarch = (id: string, over: Partial<Entry> = {}) => made(id, '2026-03-10', over);

const LEDGER: Entry[] = [
  inMarch('home-spend', { amount: money(1200), note: 'Studio rent' }),
  inMarch('null-book', { amount: money(3000) }),
  inMarch('biz-13', {
    note: 'Studio rent',
    bookId: bid('biz'),
    amount: money(5000),
    taxRate: R13,
    taxAmount: money(650),
  }),
  inMarch('biz-pay', {
    bookId: bid('biz'),
    categoryId: SALARY,
    direction: 'inflow',
    amount: money(10000),
    taxRate: R0,
    taxAmount: money(0),
  }),
  inMarch('old-hand', { bookId: bid('biz-old'), amount: money(4999), taxAmount: money(100) }),
  inMarch('old-pay', {
    bookId: bid('biz-old'),
    categoryId: SALARY,
    direction: 'inflow',
    amount: money(5001),
  }),
  inMarch('ghost-book', { bookId: bid('ghost'), amount: money(5000) }),
  inMarch('refund', {
    bookId: bid('biz'),
    direction: 'inflow',
    amount: money(2000),
    taxRate: R13,
    taxAmount: money(260),
  }),
  inMarch('usd-spend', { currency: USD, amount: money(700), taxAmount: money(70) }),
  inMarch('loan-pay', {
    kind: 'loan-payment',
    loanId: LOAN.id,
    accountId: null,
    amount: money(900),
  }),
  inMarch('loan-forgive', {
    kind: 'loan-forgiveness',
    loanId: LOAN.id,
    accountId: null,
    amount: money(800),
  }),
  // Never on a Side:
  inMarch('loan-principal', { kind: 'loan-principal', loanId: LOAN.id, amount: money(100) }),
  inMarch('loan-pay-uncategorised', {
    kind: 'loan-payment',
    loanId: LOAN.id,
    categoryId: null,
    amount: money(200),
  }),
  inMarch('correction', { kind: 'balance-correction', categoryId: null, amount: money(300) }),
  ...transferHalves('tg', '2026-03-11'),
  inMarch('waiting', { status: 'scheduled', scheduleKind: 'upcoming', dueOn: day('2026-03-20') }),
  made('february', '2026-02-27', { amount: money(1100) }),
  // Outside March, for the view reads: a Subcategory in a second Account with a labelled 13% tax,
  // and an Entry dated after any "today" the tests use.
  made('feb-sub', '2026-02-10', {
    accountId: 'acc-2' as AccountId,
    subcategoryId: SUB,
    amount: money(2300),
    taxRate: R13,
    taxLabel: 'HST',
    taxAmount: money(264),
  }),
  // Twins of it that differ in one thing only: the Account, the rate, the label.
  made('feb-twin-account', '2026-02-10', {
    subcategoryId: SUB,
    amount: money(100),
    taxRate: R13,
    taxLabel: 'HST',
    taxAmount: money(10),
  }),
  made('feb-twin-rate', '2026-02-10', {
    accountId: 'acc-2' as AccountId,
    subcategoryId: SUB,
    amount: money(200),
    taxLabel: 'HST',
    taxAmount: money(20),
  }),
  made('feb-twin-label', '2026-02-10', {
    accountId: 'acc-2' as AccountId,
    subcategoryId: SUB,
    amount: money(300),
    taxRate: R13,
    taxLabel: 'GST',
    taxAmount: money(30),
  }),
  made('feb-other-category', '2026-02-27', { categoryId: FUEL, amount: money(400) }),
  made('feb-other-sub', '2026-02-27', { subcategoryId: SUB, amount: money(500) }),
  made('feb-hand-tax', '2026-02-27', { amount: money(600), taxAmount: money(50) }),
  made('future', '2027-01-05', { bookId: bid('biz'), amount: money(900) }),
];

async function open(): Promise<void> {
  client = await openLedger([]);
  await client.transaction([
    accountStatement(testAccount({ id: 'acc-2' as AccountId, name: 'Second' })),
    ...categorySeed([
      testCategory({ id: SALARY, name: 'Salary', kind: 'income' }),
      testCategory({ id: SUB, name: 'Bread', parentId: 'cat-groceries' as CategoryId }),
      testCategory({ id: FUEL, name: 'Fuel', sortOrder: 3 }),
    ]),
    ...bookSeed([
      testBook({ id: bid('biz'), name: 'Studio' }),
      testBook({ id: bid('biz-old'), name: 'Old studio', isArchived: true, sortOrder: 2 }),
    ]),
    loanStatement(LOAN),
    ...entrySeed(LEDGER),
    { sql: `UPDATE entries SET book_id = NULL WHERE id = 'null-book'`, params: [] },
    ...setFormattingSettingsStatements(
      { customNumberFormat: true, thousandsSeparator: '.', decimalSeparator: ',' },
      utcMillis(5),
    ),
  ]);
}

const filter = (over: Partial<ReportFilter>): ReportFilter => ({ ...EMPTY_REPORT_FILTER, ...over });

/** What the domain says counts, from the stored Entries read back plainly. */
async function expected(f: ReportFilter, taxEnabled: boolean, period: Period = PERIOD) {
  const [accounts, categories, books, stored] = await Promise.all([
    listAccounts(client),
    listCategories(client),
    listBooks(client),
    client.query<{ id: string }>('SELECT id FROM entries'),
  ]);
  const ctx = {
    period,
    accounts: new Map(accounts.map((a) => [a.id, a])),
    categories: new Map(categories.map((c) => [c.id, c])),
    books,
    marks: COMMA,
    info: currencyInfoFor,
  };
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  const effective = withTaxSetting(f, taxEnabled);
  const all = LEDGER.filter((e) => stored.some((s) => s.id === e.id));
  const matched = all.filter((e) => reportEntryMatches(e, effective, ctx));
  const totals = incomeExpenseTotals(
    matched.map((e) =>
      toCountableEntry(e, e.categoryId === null ? null : (kinds.get(e.categoryId) ?? null)),
    ),
    'realized',
  );
  return {
    ids: matched.map((e) => e.id as string).sort(),
    totals,
    books,
    effective,
    matched,
    kinds,
    categories,
  };
}

/** Every read of the report for `f`, as ids and totals. */
async function reads(f: ReportFilter, taxEnabled: boolean) {
  const want = await expected(f, taxEnabled);
  const narrowing = reportNarrowing(want.effective, want.books, COMMA);
  const ctx = await sqlContext(client, { kind: 'all' }, narrowing);
  const entryFilter = toEntryFilter(want.effective, PERIOD);
  const ids: string[] = [];
  for (let cursor = null as Awaited<ReturnType<typeof listFilteredPage>>['next']; ;) {
    const page = await listFilteredPage(client, entryFilter, ctx, cursor);
    ids.push(...page.entries.map((e) => e.id));
    if (page.next === null) break;
    cursor = page.next;
  }
  const exported = await listFilteredEntriesForExport(client, entryFilter, ctx);
  const keys = await listFilteredKeys(client, entryFilter, ctx);
  const groups = await filteredTotalGroups(client, entryFilter, ctx);
  return {
    want,
    listed: ids.sort(),
    exported: exported.map((r) => r.entry.id as string).sort(),
    keyCount: keys.length,
    totals: reportTotals(groups),
  };
}

const cases: readonly [string, Partial<ReportFilter>, boolean, readonly string[] | null][] = [
  ['no narrowing', {}, true, null],
  [
    'Home only',
    { books: ['home'] },
    true,
    ['home-spend', 'loan-forgive', 'loan-pay', 'null-book', 'usd-spend'],
  ],
  ['a named Book', { books: [bid('biz')] }, true, ['biz-13', 'biz-pay', 'refund']],
  [
    'every Business Book, archived too',
    { books: ['business'] },
    true,
    ['biz-13', 'biz-pay', 'old-hand', 'old-pay', 'refund'],
  ],
  ['Home and a named Book', { books: ['home', bid('biz-old')] }, true, null],
  ['a Book with no record', { books: [bid('nope')] }, true, []],
  ['a Book id nothing is in', { books: [bid('ghost')] }, true, ['ghost-book']],
  [
    'any tax',
    { tax: { kind: 'with' } },
    true,
    ['biz-13', 'biz-pay', 'old-hand', 'refund', 'usd-spend'],
  ],
  ['no tax', { tax: { kind: 'without' } }, true, null],
  ['rate 13', { tax: { kind: 'rate', rateText: '13' } }, true, ['biz-13', 'refund']],
  ['rate 0', { tax: { kind: 'rate', rateText: '0' } }, true, ['biz-pay']],
  ['an unreadable rate', { tax: { kind: 'rate', rateText: 'abc' } }, true, null],
  [
    'tax set but the setting is off',
    { tax: { kind: 'with' } },
    false,
    [
      'biz-13',
      'biz-pay',
      'ghost-book',
      'home-spend',
      'loan-forgive',
      'loan-pay',
      'null-book',
      'old-hand',
      'old-pay',
      'refund',
      'usd-spend',
    ],
  ],
  ['income only', { side: 'income' }, true, null],
  ['at least 50,00', { minAmount: '50,00' }, true, null],
  ['up to 49,99', { maxAmount: '49,99' }, true, null],
  ['USD only', { currencies: [USD] }, true, ['usd-spend']],
  // The report's Book and Tax narrowing together with each other group.
  [
    'a Business Book with tax, and the chosen Account',
    { books: ['business'], tax: { kind: 'with' }, accountIds: [DEFAULT_ACCOUNT_ID] },
    true,
    ['biz-13', 'biz-pay', 'old-hand', 'refund'],
  ],
  [
    'a Business Book with tax, and another Account',
    { books: ['business'], tax: { kind: 'with' }, accountIds: ['other' as AccountId] },
    true,
    [],
  ],
  ['Home with the Salary Category', { books: ['home'], categoryIds: [SALARY] }, true, []],
  [
    'a Business Book with tax, every Category but Salary',
    { books: ['business'], tax: { kind: 'with' }, categoryIds: [SALARY], notTheseCategories: true },
    true,
    ['biz-13', 'old-hand', 'refund'],
  ],
  [
    'a Business Book with tax, Salary only',
    { books: ['business'], tax: { kind: 'with' }, categoryIds: [SALARY] },
    true,
    ['biz-pay'],
  ],
  [
    'a Business Book and the search "rent"',
    { books: [bid('biz')], search: 'rent' },
    true,
    ['biz-13'],
  ],
  [
    'rate 13 and the search "rent"',
    { tax: { kind: 'rate', rateText: '13' }, search: 'rent' },
    true,
    ['biz-13'],
  ],
  [
    'a deleted Account with Business and tax',
    { books: ['business'], tax: { kind: 'with' }, accountIds: ['gone' as AccountId] },
    true,
    [],
  ],
  [
    'a deleted Category with Business and tax',
    { books: ['business'], tax: { kind: 'with' }, categoryIds: ['gone' as CategoryId] },
    true,
    [],
  ],
];

describe('Custom Report reads', () => {
  it.each(cases)(
    '%s: list, export, count and totals equal the domain match',
    async (_n, over, taxOn, ids) => {
      await open();
      const out = await reads(filter(over), taxOn);
      expect(out.listed).toEqual(out.want.ids);
      expect(out.exported).toEqual(out.want.ids);
      expect(out.keyCount).toBe(out.want.ids.length);
      const wantTotals = [...out.want.totals].sort(([a], [b]) => a.localeCompare(b));
      expect(out.totals).toHaveLength(wantTotals.length);
      for (const [i, [currency, t]] of wantTotals.entries()) {
        const got = out.totals[i];
        expect(got?.currency).toBe(currency);
        expect(got?.income).toBe(t.income);
        expect(got?.expense).toBe(t.expense);
        expect(got?.taxCollected).toBe(t.incomeTax);
        expect(got?.taxPaid).toBe(t.expenseTax);
      }
      if (ids !== null) expect(out.listed).toEqual(ids);
    },
  );

  it('keeps Realized Entries on a Side only', async () => {
    await open();
    const out = await reads(filter({}), true);
    expect(out.listed).toEqual([
      'biz-13',
      'biz-pay',
      'ghost-book',
      'home-spend',
      'loan-forgive',
      'loan-pay',
      'null-book',
      'old-hand',
      'old-pay',
      'refund',
      'usd-spend',
    ]);
  });

  it('an empty Book list (no Business Book left to pick) matches nothing', async () => {
    await open();
    const narrowing = { bookIds: [], tax: { kind: 'any' }, taxRate: null } as const;
    const ctx = await sqlContext(client, { kind: 'all' }, narrowing);
    const page = await listFilteredPage(
      client,
      toEntryFilter(EMPTY_REPORT_FILTER, PERIOD),
      ctx,
      null,
    );
    expect(page.entries).toEqual([]);
  });

  it('carries tax on each side, a Refund lowering its own', async () => {
    await open();
    const out = await reads(filter({ currencies: ['CAD' as CurrencyCode] }), true);
    expect(out.totals).toMatchObject([
      {
        currency: 'CAD',
        income: 15001,
        expense: 18899,
        taxCollected: 0,
        taxPaid: 490,
      },
    ]);
  });
});

const ALL_TIME = periodOf('all-time', day('2026-12-21'));

/** The view reads of one report over every date, with what the domain says they hold. */
async function viewReads(f: ReportFilter) {
  const want = await expected(f, true, ALL_TIME);
  const narrowing = reportNarrowing(want.effective, want.books, COMMA);
  const ctx = await sqlContext(client, { kind: 'all' }, narrowing);
  const entryFilter = toEntryFilter(want.effective, ALL_TIME);
  const groups: BreakdownTotalsGroup[] = want.matched.map((e) => ({
    currency: e.currency,
    kind: e.kind,
    categoryKind: e.categoryId === null ? null : (want.kinds.get(e.categoryId) ?? null),
    direction: e.direction,
    amount: e.amount,
    tax: e.taxAmount ?? money(0),
    month: day(`${e.occurredOn.slice(0, 7)}-01`),
    categoryId: e.categoryId,
    subcategoryId: e.subcategoryId,
    accountId: e.accountId,
    bookId: e.bookId,
    taxLabel: e.taxLabel,
    taxRate: e.taxRate,
    hasTax: e.taxRate !== null || e.taxAmount !== null,
  }));
  return { want, narrowing, ctx, entryFilter, groups };
}

const viewCases: readonly [string, Partial<ReportFilter>][] = [
  ['no narrowing', {}],
  ['every Business Book with tax', { books: ['business'], tax: { kind: 'with' } }],
  ['Home', { books: ['home'] }],
  ['no tax', { tax: { kind: 'without' } }],
  ['rate 13', { tax: { kind: 'rate', rateText: '13' } }],
];

const blockKeys = (groupBy: BreakdownKey, thenBy: BreakdownKey | 'none') => ({
  groupBy,
  thenBy,
  label: (key: unknown) => JSON.stringify(key),
  deleted: () => false,
});

describe('Custom Report view reads', () => {
  it.each(viewCases)('%s: Breakdown groups fold like the domain match', async (_n, over) => {
    await open();
    const { want, ctx, entryFilter, groups } = await viewReads(filter(over));
    const read = await filteredBreakdownGroups(client, entryFilter, ctx);
    const pairs: [BreakdownKey, BreakdownKey | 'none'][] = [
      ...BREAKDOWN_KEYS.map((key): [BreakdownKey, 'none'] => [key, 'none']),
      ['main-category', 'subcategory'],
      ['book', 'tax-rate'],
      ['account', 'month'],
    ];
    for (const [groupBy, thenBy] of pairs) {
      const keys = blockKeys(groupBy, thenBy);
      expect(breakdownBlocks(read, keys, await listCategories(client))).toEqual(
        breakdownBlocks(groups, keys, await listCategories(client)),
      );
    }
    expect(want.matched.length).toBe(groups.length);
  });

  it('keeps the groups apart by Account, Book, Subcategory, tax label and hand-entered tax', async () => {
    await open();
    const { ctx, entryFilter } = await viewReads(filter({}));
    const read = await filteredBreakdownGroups(client, entryFilter, ctx);
    expect(new Set(read.map((g) => g.accountId))).toEqual(
      new Set([DEFAULT_ACCOUNT_ID, 'acc-2', null]),
    );
    expect(new Set(read.map((g) => g.bookId))).toEqual(
      new Set([HOME_BOOK_ID, 'biz', 'biz-old', 'ghost']),
    );
    expect(read.some((g) => g.subcategoryId === SUB && g.taxLabel === 'HST')).toBe(true);
    expect(read.some((g) => g.hasTax && g.taxRate === null)).toBe(true);
    expect(read.some((g) => g.taxRate === R13 && g.taxLabel === null)).toBe(true);
    expect(new Set(read.map((g) => g.month)).size).toBeGreaterThan(2);
    expect(new Set(read.map((g) => g.currency))).toEqual(new Set(['CAD', 'USD']));
  });

  it.each(viewCases)('%s: Trend day and month groups sum to the totals', async (_n, over) => {
    await open();
    const { ctx, entryFilter, groups } = await viewReads(filter(over));
    const all = reportTotals(await filteredTotalGroups(client, entryFilter, ctx));
    expect(all).toEqual(reportTotals(groups));
    expect(reportTotals(await filteredDayTotalGroups(client, entryFilter, ctx))).toEqual(all);
    expect(reportTotals(await filteredMonthTotalGroups(client, entryFilter, ctx))).toEqual(all);
  });

  it('reads the first and last Posted date with and without narrowing', async () => {
    await open();
    const { ctx, entryFilter } = await viewReads(filter({ books: ['home'] }));
    expect(await postedSpan(client, entryFilter, ctx)).toEqual({
      first: day('2026-02-10'),
      last: day('2026-03-10'),
    });
    const bare = await sqlContext(client, { kind: 'all' });
    const all = toEntryFilter(EMPTY_REPORT_FILTER, ALL_TIME);
    expect(await postedSpan(client, all, bare)).toEqual({
      first: day('2026-02-10'),
      last: day('2027-01-05'),
    });
    // Neither an earlier Loan payment nor an earlier Transfer is a first Posted date.
    await client.transaction(
      entrySeed([
        made('early-loan', '2026-01-05', { kind: 'loan-payment', loanId: LOAN.id }),
        ...transferHalves('early-move', '2026-01-06'),
      ]),
    );
    expect(await firstPostedOn(client, all, bare)).toBe(day('2026-02-10'));
  });

  it('gives no Posted span when nothing matches', async () => {
    await open();
    const { ctx, entryFilter } = await viewReads(filter({ books: [bid('nope')] }));
    expect(await postedSpan(client, entryFilter, ctx)).toBeNull();
  });
});
