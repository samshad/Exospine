// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  type BookId,
  type CategoryId,
  type CivilDate,
  countsInReturnTotals,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  type Entry,
  HOME_BOOK_ID,
  type LoanId,
  type MinorUnits,
  parseTaxRate,
  RETURN_ENTRY_KINDS,
  TAXED_ENTRY_KINDS,
  type TaxBookPick,
  taxBookIds,
  taxPeriodTotals,
  type TaxRate,
  type TaxTotalsGroup,
  toCountableEntry,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listFilteredEntriesForExport } from '../repositories/csv-export-repository';
import { listFilteredKeys, listFilteredPage } from '../repositories/filtered-entries';
import { filteredBreakdownGroups } from '../repositories/filtered-totals';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const day = (s: string) => s as CivilDate;
const money = (n: number) => n as MinorUnits;
const bid = (s: string) => s as BookId;
const rate = (text: string): TaxRate => {
  const read = parseTaxRate(text);
  if (!read.ok) throw new Error(`bad rate ${text}`);
  return read.value;
};

const SALES = 'cat-sales' as CategoryId;
const USD = 'USD' as CurrencyCode;
const R13 = rate('13');
const NONE_LOAN = testLoan({ id: 'loan-none' as LoanId, bookId: bid('biz') });
const CASH_LOAN = testLoan({
  id: 'loan-cash' as LoanId,
  bookId: bid('biz'),
  startMode: 'account',
  accountId: DEFAULT_ACCOUNT_ID,
});

const inJuly = (id: string, over: Partial<Entry> = {}) => made(id, '2026-07-10', over);
const shop = (id: string, over: Partial<Entry> = {}) => inJuly(id, { bookId: bid('biz'), ...over });
const taxed = (amount: number, tax: number, taxLabel: string | null = null) => ({
  amount: money(amount),
  taxRate: R13,
  taxAmount: money(tax),
  taxLabel,
});
const sale = { categoryId: SALES, direction: 'inflow' as const };

const LEDGER: Entry[] = [
  inJuly('home-spend', { amount: money(1000) }),
  inJuly('home-null-book', { amount: money(200) }),
  inJuly('home-taxed', taxed(500, 65)),
  shop('sale', { ...sale, ...taxed(10000, 1300, 'HST') }),
  shop('buy', taxed(3000, 390, 'HST')),
  shop('refund', { direction: 'inflow', ...taxed(1000, 130, 'HST') }),
  shop('usd-buy', { currency: USD, amount: money(700), taxRate: R13, taxAmount: money(70) }),
  shop('usd-sale', { ...sale, currency: USD, amount: money(2000) }),
  loanRow('forgive', NONE_LOAN.id, 'loan-forgiveness', 800, {
    bookId: bid('biz'),
    accountId: null,
    categoryId: 'cat-groceries' as CategoryId,
    occurredOn: day('2026-07-10'),
  }),
  loanRow('pay-no-account', NONE_LOAN.id, 'loan-payment', 900, {
    bookId: bid('biz'),
    accountId: null,
    occurredOn: day('2026-07-10'),
    ...sale,
  }),
  // Into an Account, so no Category (ADR 0036).
  loanRow('pay-into-account', CASH_LOAN.id, 'loan-payment', 400, {
    bookId: bid('biz'),
    occurredOn: day('2026-07-10'),
    direction: 'inflow',
  }),
  loanRow('principal', CASH_LOAN.id, 'loan-principal', 100, {
    bookId: bid('biz'),
    occurredOn: day('2026-07-10'),
  }),
  inJuly('old-taxed', { bookId: bid('biz-old'), ...taxed(600, 78) }),
  shop('waiting', {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    dueOn: day('2026-07-20'),
    ...taxed(5555, 555),
  }),
  shop('skipped', { status: 'skipped', scheduleKind: 'upcoming', ...taxed(6666, 666) }),
  shop('no-label', taxed(200, 26)),
  shop('off-rate', taxed(1000, 7)),
  shop('typed-tax', { amount: money(400), taxAmount: money(50) }),
  shop('no-category', { categoryId: null, ...taxed(4444, 444) }),
  inJuly('gone-book', { bookId: bid('ghost'), ...taxed(5000, 650) }),
  loanRow('pay-taxed', NONE_LOAN.id, 'loan-payment', 300, {
    bookId: bid('biz'),
    accountId: null,
    categoryId: 'cat-groceries' as CategoryId,
    occurredOn: day('2026-07-10'),
    taxRate: R13,
    taxAmount: money(39),
    taxLabel: 'GST',
  }),
  shop('above', taxed(100, 900, 'HST')),
  shop('no-amount', { ...sale, amount: money(150), taxRate: R13 }),
  shop('empty-label', taxed(100, 13, '')),
  shop('correction', { kind: 'balance-correction', categoryId: null, amount: money(30) }),
  ...transferHalves('tg', '2026-07-11', { bookId: bid('biz') }),
];

async function open(ledger: readonly Entry[] = LEDGER): Promise<void> {
  client = await openLedger([]);
  await client.transaction([
    ...categorySeed([testCategory({ id: SALES, name: 'Sales', kind: 'income' })]),
    ...bookSeed([
      testBook({ id: bid('biz'), name: 'Studio' }),
      testBook({ id: bid('biz-old'), name: 'Old studio', isArchived: true, sortOrder: 2 }),
    ]),
    loanStatement(NONE_LOAN),
    loanStatement(CASH_LOAN),
    ...entrySeed(ledger),
    { sql: `UPDATE entries SET book_id = NULL WHERE id = 'home-null-book'`, params: [] },
  ]);
}

/** The narrowing a Tax Report builds: the figures and the file, or the taxed list and its count. */
function narrowingOf(bookIds: readonly BookId[], entries: 'counted' | 'taxed'): ReportNarrowing {
  return entries === 'counted'
    ? { bookIds, tax: { kind: 'any' }, taxRate: null, kinds: RETURN_ENTRY_KINDS }
    : { bookIds, tax: { kind: 'with' }, taxRate: null, kinds: TAXED_ENTRY_KINDS };
}

async function context(narrowing: ReportNarrowing) {
  return sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
}

async function readGroups(narrowing: ReportNarrowing) {
  return filteredBreakdownGroups(client, EMPTY_FILTER, await context(narrowing));
}

/** The reference: the rows `countsInReturnTotals` keeps, one group each, read off the fixture. */
async function referenceGroups(): Promise<TaxTotalsGroup[]> {
  const categories = await listCategories(client);
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  return LEDGER.flatMap((e) => {
    const categoryKind = e.categoryId === null ? null : (kinds.get(e.categoryId) ?? null);
    if (!countsInReturnTotals(toCountableEntry(e, categoryKind))) return [];
    return [
      {
        currency: e.currency,
        kind: e.kind,
        categoryKind,
        direction: e.direction,
        amount: e.amount,
        tax: e.taxAmount ?? money(0),
        month: day(`${e.occurredOn.slice(0, 7)}-01`),
        categoryId: e.categoryId,
        subcategoryId: e.subcategoryId,
        accountId: e.accountId,
        bookId: e.id === 'home-null-book' ? HOME_BOOK_ID : e.bookId,
        taxLabel: e.taxLabel,
        taxRate: e.taxRate,
        hasTax: e.taxRate !== null || e.taxAmount !== null,
        count: 1,
      },
    ];
  });
}

/** How many Entries the groups hold per Book, kind and Category Kind. */
function entryCounts(groups: readonly TaxTotalsGroup[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const g of groups) {
    const key = `${g.bookId}/${g.kind}/${String(g.categoryKind)}`;
    counts[key] = (counts[key] ?? 0) + g.count;
  }
  return counts;
}

describe('Tax Report reads', () => {
  it.each<TaxBookPick>(['all', 'home', 'business', bid('biz'), bid('biz-old')])(
    'the SQL groups of a return (%s) fold like the Entries the domain counts',
    async (pick) => {
      await open();
      const [books, categories] = await Promise.all([listBooks(client), listCategories(client)]);
      const read = await readGroups(narrowingOf(taxBookIds(pick, books), 'counted'));
      const reference = await referenceGroups();
      const picked = taxBookIds(pick, books);
      // The fold drops Books and kinds itself, so the raw groups are compared first.
      expect(entryCounts(read)).toEqual(
        entryCounts(reference.filter((g) => picked.includes(g.bookId))),
      );
      const fold = (groups: readonly TaxTotalsGroup[]) =>
        taxPeriodTotals(groups, pick, books, categories);
      expect(fold(read)).toEqual(fold(reference));
    },
  );

  it('gives the figures of the fixture, restored rows read as the plan says', async () => {
    await open();
    const [books, categories] = await Promise.all([listBooks(client), listCategories(client)]);
    const read = await readGroups(narrowingOf(taxBookIds('all', books), 'counted'));
    const [cad, usd] = taxPeriodTotals(read, 'all', books, categories);
    expect(cad).toMatchObject({
      currency: 'CAD',
      figures: {
        taxedIncome: 8850,
        nonTaxedIncome: 900,
        totalIncome: 11050,
        expensesPreTax: 3366,
        totalExpenses: 4700,
        taxCollected: 1300,
        taxPaid: 1334,
        netTax: -34,
      },
      home: { taxCollected: 0, taxPaid: 65 },
      count: 15,
    });
    // A Loan Payment's stored "GST" makes no row; the empty label joins the unlabelled "Tax" row.
    expect(cad?.labels).toEqual([
      { label: 'HST', taxCollected: 1300, taxPaid: 1160, netTax: 140 },
      { label: 'Tax', taxCollected: 0, taxPaid: 174, netTax: -174 },
    ]);
    expect(usd).toMatchObject({
      currency: 'USD',
      figures: { totalIncome: 2000, totalExpenses: 700, taxPaid: 70 },
      count: 2,
    });
  });

  async function figuresOf(ledger: readonly Entry[]) {
    await open(ledger);
    const [books, categories] = await Promise.all([listBooks(client), listCategories(client)]);
    const read = await readGroups(narrowingOf(taxBookIds('all', books), 'counted'));
    return taxPeriodTotals(read, 'all', books, categories);
  }

  it('reads a negative stored tax as none and drops no Entry beside it', async () => {
    const [cad] = await figuresOf([
      shop('untaxed', { amount: money(1000) }),
      shop('good', taxed(5000, 100)),
      shop('negative', taxed(3000, -500)),
    ]);
    expect(cad).toMatchObject({ figures: { totalExpenses: 9000, taxPaid: 100 }, count: 3 });
  });

  it('keeps a lone Loan Payment with a negative stored tax as an expense with no tax', async () => {
    const [cad] = await figuresOf([
      loanRow('pay-negative', NONE_LOAN.id, 'loan-payment', 900, {
        bookId: bid('biz'),
        accountId: null,
        categoryId: 'cat-groceries' as CategoryId,
        occurredOn: day('2026-07-10'),
        taxAmount: money(-5),
      }),
    ]);
    expect(cad).toMatchObject({ figures: { totalExpenses: 900, taxPaid: 0 }, count: 1 });
  });

  it('counts the Entries of each group', async () => {
    await open();
    const read = await readGroups(narrowingOf([HOME_BOOK_ID], 'counted'));
    // The Home spend and the one with no Book share a group; the taxed one is its own.
    expect(read.map((g) => [g.amount, g.count])).toEqual([
      [1200, 2],
      [500, 1],
    ]);
  });

  it('leaves out forgiveness for a return and keeps the No-account Loan payment', async () => {
    await open();
    const read = await readGroups(narrowingOf([bid('biz')], 'counted'));
    expect(read.filter((g) => g.kind === 'loan-forgiveness')).toEqual([]);
    expect(read.filter((g) => g.kind === 'loan-payment').map((g) => g.amount)).toEqual([900, 300]);
  });

  it('reads every kind that takes a Side when the narrowing names none', async () => {
    await open();
    const read = await readGroups({ bookIds: [bid('biz')], tax: { kind: 'any' }, taxRate: null });
    expect(read.filter((g) => g.kind === 'loan-forgiveness').map((g) => g.amount)).toEqual([800]);
  });

  /** A payment of 880.00 posted in the business Book, 46.67 of it interest. */
  const interestPaid = (id: string, over: Partial<Entry> = {}) =>
    loanRow(id, CASH_LOAN.id, 'loan-payment', 88_000, {
      bookId: bid('biz'),
      categoryId: 'cat-groceries' as CategoryId,
      loanInterestAmount: money(4667),
      occurredOn: day('2026-07-10'),
      direction: 'outflow',
      ...over,
    });

  it.each<[string, Partial<Entry>, object]>([
    ['Borrowed', {}, { expensesPreTax: 4667, totalExpenses: 4667, totalIncome: 0 }],
    [
      'Lent',
      { categoryId: SALES, direction: 'inflow' },
      { nonTaxedIncome: 4667, totalIncome: 4667, totalExpenses: 0 },
    ],
  ])('shows only the interest of a %s payment', async (_name, over, figures) => {
    const [cad] = await figuresOf([
      interestPaid('paid', over),
      interestPaid('waiting-pay', { ...over, status: 'scheduled', scheduleKind: 'upcoming' }),
      interestPaid('home-pay', { ...over, bookId: HOME_BOOK_ID }),
    ]);
    // The Home one is among the block's Entries and in no figure of the return.
    expect(cad).toMatchObject({ figures: { ...figures, taxPaid: 0, taxCollected: 0 }, count: 2 });
  });

  it('shows nothing for a payment with no interest into or out of an Account', async () => {
    const bare = { categoryId: null, loanInterestAmount: null };
    expect(await figuresOf([interestPaid('bare', bare)])).toEqual([]);
  });

  async function ids(entries: 'counted' | 'taxed') {
    const books = await listBooks(client);
    const ctx = await context(narrowingOf(taxBookIds('all', books), entries));
    const page = await listFilteredPage(client, EMPTY_FILTER, ctx, null);
    const keys = await listFilteredKeys(client, EMPTY_FILTER, ctx);
    const file = await listFilteredEntriesForExport(client, EMPTY_FILTER, ctx);
    return {
      listed: page.entries.map((e) => e.id as string).sort(),
      count: keys.length,
      exported: file.map((r) => r.entry.id as string).sort(),
    };
  }

  const TAXED = [
    'above',
    'buy',
    'empty-label',
    'home-taxed',
    'no-amount',
    'no-label',
    'off-rate',
    'old-taxed',
    'refund',
    'sale',
    'typed-tax',
    'usd-buy',
  ];

  it('lists and counts the taxed Entries, a Loan Payment with stored tax left out', async () => {
    await open();
    const out = await ids('taxed');
    expect(out.listed).toEqual(TAXED);
    expect(out.count).toBe(TAXED.length);
  });

  it('gives the Entries file every Entry of a return and no forgiveness', async () => {
    await open();
    const out = await ids('counted');
    expect(out.exported).toEqual(
      [...TAXED, 'home-null-book', 'home-spend', 'pay-no-account', 'pay-taxed', 'usd-sale'].sort(),
    );
  });
});
