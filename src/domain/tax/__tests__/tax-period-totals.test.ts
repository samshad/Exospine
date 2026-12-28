import { describe, expect, it } from 'vitest';

import {
  HOME_BOOK_ID,
  MAX_MINOR_UNITS,
  netTaxWord,
  taxPeriodTotals,
  TOO_LARGE,
  type TaxBookPick,
  type TaxPeriodBlock,
  type TaxTotalsGroup,
} from '../..';
import { EUR, USD } from '../../__tests__/standard-entry-fixtures';
import {
  BOOKS,
  bookId,
  CATEGORIES,
  categoryId,
  g,
  home,
  income,
  odd,
  old,
  rate,
  shop,
  studio,
} from './tax-period-fixtures';

const totals = (groups: readonly TaxTotalsGroup[], pick: TaxBookPick = 'all') =>
  taxPeriodTotals(groups, pick, BOOKS, CATEGORIES);

const only = (groups: readonly TaxTotalsGroup[], pick: TaxBookPick = 'all'): TaxPeriodBlock => {
  const [block, ...rest] = totals(groups, pick);
  expect(rest).toEqual([]);
  if (block === undefined) throw new Error('no block');
  return block;
};

const ZERO = {
  taxedIncome: 0,
  nonTaxedIncome: 0,
  totalIncome: 0,
  expensesPreTax: 0,
  totalExpenses: 0,
  taxCollected: 0,
  taxPaid: 0,
  netTax: 0,
};

describe('taxPeriodTotals figures', () => {
  it('splits taxed from non-taxed income and takes the tax out of expenses', () => {
    const block = only([
      g({ ...income, amount: 11_300, tax: 1_300 }),
      g({ ...income, amount: 2_000 }),
      g({ amount: 5_650, tax: 650 }),
      g({ amount: 400 }),
    ]);
    expect(block.figures).toEqual({
      taxedIncome: 10_000,
      nonTaxedIncome: 2_000,
      totalIncome: 13_300,
      expensesPreTax: 5_400,
      totalExpenses: 6_050,
      taxCollected: 1_300,
      taxPaid: 650,
      netTax: 650,
    });
    expect(block.count).toBe(4);
  });

  it('lets a Refund lower its own side and that side tax', () => {
    const block = only([
      g({ ...income, amount: 11_300, tax: 1_300 }),
      g({ ...income, direction: 'outflow', amount: 1_130, tax: 130 }),
      g({ amount: 5_650, tax: 650 }),
      g({ direction: 'inflow', amount: 565, tax: 65 }),
    ]);
    expect(block.figures).toMatchObject({
      taxedIncome: 9_000,
      totalIncome: 10_170,
      taxCollected: 1_170,
      expensesPreTax: 4_500,
      totalExpenses: 5_085,
      taxPaid: 585,
      netTax: 585,
    });
  });

  it('leaves out Loan Forgiveness, Loan Principal and Transfers', () => {
    expect(
      totals([
        g({ kind: 'loan-forgiveness', amount: 100 }),
        g({ kind: 'loan-principal', amount: 200 }),
        g({ kind: 'transfer', categoryKind: null, amount: 300 }),
      ]),
    ).toEqual([]);
  });

  it('does not count an Entry with no Category', () => {
    expect(totals([g({ categoryKind: null, categoryId: null, amount: 100 })])).toEqual([]);
    expect(
      only([g({ amount: 100 }), g({ categoryKind: null, categoryId: null, amount: 900 })]),
    ).toMatchObject({ count: 1, figures: { totalExpenses: 100 } });
  });

  it('counts a Loan Payment in full with no tax, whatever is stored on it', () => {
    const block = only([
      g({ kind: 'loan-payment', amount: 1_000, tax: 130, taxLabel: 'VAT', taxRate: rate('13') }),
      g({ ...income, kind: 'loan-payment', amount: 500, tax: 65, taxLabel: 'GST' }),
    ]);
    expect(block.figures).toEqual({
      ...ZERO,
      nonTaxedIncome: 500,
      totalIncome: 500,
      expensesPreTax: 1_000,
      totalExpenses: 1_000,
    });
    expect(block.labels).toEqual([]);
    expect(block.count).toBe(2);
  });

  it('uses a tax above its amount as stored', () => {
    expect(only([g({ amount: 100, tax: 150 })]).figures).toMatchObject({
      taxPaid: 150,
      expensesPreTax: -50,
      totalExpenses: 100,
    });
  });

  it('counts a rate with no tax amount as taxed with 0 tax', () => {
    const block = only([g({ ...income, amount: 800, taxRate: rate('13'), hasTax: true })]);
    expect(block.figures).toMatchObject({ taxedIncome: 800, nonTaxedIncome: 0, taxCollected: 0 });
  });

  it('counts a 0% Entry as taxed', () => {
    const block = only([g({ ...income, amount: 800, tax: 0, taxRate: rate('0') })]);
    expect(block.figures).toMatchObject({ taxedIncome: 800, nonTaxedIncome: 0 });
  });

  it('uses the stored tax when it is off its rate, and typed tax with no rate', () => {
    expect(only([g({ amount: 1_130, tax: 7, taxRate: rate('13') })]).figures.taxPaid).toBe(7);
    expect(only([g({ amount: 1_130, tax: 9 })]).figures.taxPaid).toBe(9);
  });

  it('counts an archived business Book and leaves out a Book that is gone', () => {
    const block = only([
      g({ bookId: old.id, amount: 565, tax: 65 }),
      g({ bookId: bookId('gone'), amount: 1_130, tax: 130 }),
    ]);
    expect(block.figures.taxPaid).toBe(65);
    expect(block.count).toBe(1);
  });

  it('keeps each currency apart, in code order', () => {
    const blocks = totals([g({ amount: 100 }), g({ currency: EUR, amount: 200 })]);
    expect(blocks.map((b) => [b.currency, b.figures.totalExpenses])).toEqual([
      [EUR, 200],
      [USD, 100],
    ]);
  });

  it('keeps the tax of each currency in its own block', () => {
    const blocks = totals([
      g({ ...income, amount: 11_300, tax: 1_300, taxLabel: 'HST' }),
      g({ bookId: studio.id, amount: 5_650, tax: 650, taxLabel: 'PST' }),
      g({ ...income, currency: EUR, amount: 22_600, tax: 2_600, taxLabel: 'VAT' }),
      g({
        currency: EUR,
        bookId: studio.id,
        categoryId: categoryId('office'),
        amount: 3_390,
        tax: 390,
        taxLabel: 'MwSt',
      }),
    ]);
    expect(blocks.map((b) => b.currency)).toEqual(['EUR', 'USD']);
    const [eur, usd] = blocks;

    expect(eur?.figures).toEqual({
      taxedIncome: 20_000,
      nonTaxedIncome: 0,
      totalIncome: 22_600,
      expensesPreTax: 3_000,
      totalExpenses: 3_390,
      taxCollected: 2_600,
      taxPaid: 390,
      netTax: 2_210,
    });
    expect(usd?.figures).toEqual({
      taxedIncome: 10_000,
      nonTaxedIncome: 0,
      totalIncome: 11_300,
      expensesPreTax: 5_000,
      totalExpenses: 5_650,
      taxCollected: 1_300,
      taxPaid: 650,
      netTax: 650,
    });

    expect(eur?.labels).toEqual([
      { label: 'MwSt', taxCollected: 0, taxPaid: 390, netTax: -390 },
      { label: 'VAT', taxCollected: 2_600, taxPaid: 0, netTax: 2_600 },
    ]);
    expect(usd?.labels).toEqual([
      { label: 'HST', taxCollected: 1_300, taxPaid: 0, netTax: 1_300 },
      { label: 'PST', taxCollected: 0, taxPaid: 650, netTax: -650 },
    ]);

    expect(eur?.books).toEqual([
      { bookId: shop.id, count: 1, taxCollected: 2_600, taxPaid: 0, netTax: 2_600 },
      { bookId: studio.id, count: 1, taxCollected: 0, taxPaid: 390, netTax: -390 },
      { bookId: home.id, count: 0, taxCollected: 0, taxPaid: 0, netTax: null },
    ]);
    expect(usd?.books).toEqual([
      { bookId: shop.id, count: 1, taxCollected: 1_300, taxPaid: 0, netTax: 1_300 },
      { bookId: studio.id, count: 1, taxCollected: 0, taxPaid: 650, netTax: -650 },
      { bookId: home.id, count: 0, taxCollected: 0, taxPaid: 0, netTax: null },
    ]);

    const row = { taxedIncome: 0, nonTaxedIncome: 0, expensesPreTax: 0, taxPaid: 0 };
    expect(eur?.categories).toHaveLength(2);
    expect(eur?.categories).toEqual(
      expect.arrayContaining([
        { ...row, categoryId: categoryId('sales'), taxedIncome: 20_000 },
        { ...row, categoryId: categoryId('office'), expensesPreTax: 3_000, taxPaid: 390 },
      ]),
    );
    expect(usd?.categories).toHaveLength(2);
    expect(usd?.categories).toEqual(
      expect.arrayContaining([
        { ...row, categoryId: categoryId('sales'), taxedIncome: 10_000 },
        { ...row, categoryId: categoryId('supplies'), expensesPreTax: 5_000, taxPaid: 650 },
      ]),
    );
  });

  it('keeps Home tax apart from the return', () => {
    const block = only([
      g({ amount: 565, tax: 65 }),
      g({ bookId: HOME_BOOK_ID, amount: 1_130, tax: 130 }),
      g({ ...income, bookId: HOME_BOOK_ID, amount: 226, tax: 26 }),
    ]);
    expect(block.figures).toMatchObject({ totalExpenses: 565, totalIncome: 0, taxPaid: 65 });
    expect(block.home).toEqual({ taxCollected: 26, taxPaid: 130 });
  });

  it('gives Home figures when Home is picked, and no Home part for business Books', () => {
    const groups = [
      g({ amount: 565, tax: 65 }),
      g({ bookId: HOME_BOOK_ID, amount: 1_130, tax: 130 }),
    ];
    expect(only(groups, 'home')).toMatchObject({
      figures: { totalExpenses: 1_130, taxPaid: 130 },
      home: { taxCollected: 0, taxPaid: 130 },
      count: 1,
    });
    expect(only(groups, 'business').home).toBeNull();
    expect(only(groups, shop.id).home).toBeNull();
  });

  it('shows Business figures as zero under All when only Home has a second currency', () => {
    const [eur] = totals([
      g({ amount: 100 }),
      g({ currency: EUR, bookId: HOME_BOOK_ID, amount: 200 }),
    ]);
    expect(eur).toMatchObject({ currency: EUR, figures: ZERO, count: 1 });
  });

  it('makes only the figures built on a part beyond the limit too large', () => {
    const big = g({ ...income, amount: MAX_MINOR_UNITS });
    const block = only([big, big, g({ amount: 565, tax: 65 })]);
    expect(block.figures).toMatchObject({
      nonTaxedIncome: TOO_LARGE,
      totalIncome: TOO_LARGE,
      taxedIncome: 0,
      expensesPreTax: 500,
      netTax: -65,
    });
  });

  it('keeps non-taxed income exact beside a taxed income beyond the limit', () => {
    const big = g({ ...income, amount: MAX_MINOR_UNITS, tax: 0 });
    expect(only([big, big, g({ ...income, amount: 2_000 })]).figures).toMatchObject({
      taxedIncome: TOO_LARGE,
      nonTaxedIncome: 2_000,
      totalIncome: TOO_LARGE,
      taxCollected: 0,
    });
  });

  it('spreads a tax beyond the limit to its pre-tax part, its side and the net only', () => {
    const block = only([
      g({ amount: 565, tax: MAX_MINOR_UNITS }),
      g({ amount: 565, tax: MAX_MINOR_UNITS }),
      g({ ...income, amount: 11_300, tax: 1_300 }),
    ]);
    expect(block.figures).toEqual({
      taxedIncome: 10_000,
      nonTaxedIncome: 0,
      totalIncome: 11_300,
      expensesPreTax: TOO_LARGE,
      totalExpenses: 1_130,
      taxCollected: 1_300,
      taxPaid: TOO_LARGE,
      netTax: TOO_LARGE,
    });
  });

  it('keeps a Home part, a Book or a Category beyond the limit out of the others', () => {
    const tooMuch = { amount: 100, tax: MAX_MINOR_UNITS };
    const block = only([
      g({ amount: 565, tax: 65 }),
      g({ ...tooMuch, bookId: HOME_BOOK_ID }),
      g({ ...tooMuch, bookId: HOME_BOOK_ID }),
    ]);
    expect(block.figures).toMatchObject({ expensesPreTax: 500, taxPaid: 65, netTax: -65 });
    expect(block.home).toEqual({ taxCollected: 0, taxPaid: TOO_LARGE });
    expect(block.books.map((b) => b.taxPaid)).toEqual([65, 0, TOO_LARGE]);

    const office = { ...tooMuch, categoryId: categoryId('office') };
    const { categories } = only([g({ amount: 565, tax: 65 }), g(office), g(office)]);
    expect(categories.map((c) => c.taxPaid)).toEqual([65, TOO_LARGE]);
  });

  it('leaves out a Book of unknown kind', () => {
    expect(totals([g({ bookId: odd.id, amount: 565, tax: 65 })])).toEqual([]);
    expect(totals([g({ bookId: odd.id, amount: 565, tax: 65 })], 'business')).toEqual([]);
  });
});

describe('taxPeriodTotals label rows', () => {
  it('gives one row per label with all rates together, A to Z, unlabelled last as "Tax"', () => {
    const block = only([
      g({ amount: 100, tax: 5, taxRate: rate('5') }),
      g({ amount: 100, tax: 13, taxLabel: 'VAT', taxRate: rate('13') }),
      g({ amount: 100, tax: 15, taxLabel: 'VAT', taxRate: rate('15') }),
      g({ ...income, amount: 100, tax: 7, taxLabel: 'Levy' }),
      g({ amount: 100, tax: 2, taxLabel: '' }),
    ]);
    expect(block.labels).toEqual([
      { label: 'Levy', taxCollected: 7, taxPaid: 0, netTax: 7 },
      { label: 'VAT', taxCollected: 0, taxPaid: 28, netTax: -28 },
      { label: 'Tax', taxCollected: 0, taxPaid: 7, netTax: -7 },
    ]);
  });

  it('gives no rows for one label, even beside untaxed Entries', () => {
    expect(only([g({ amount: 100, tax: 13, taxLabel: 'VAT' }), g({ amount: 50 })]).labels).toEqual(
      [],
    );
  });

  it('gives two rows for one label plus unlabelled tax', () => {
    const block = only([g({ amount: 100, tax: 13, taxLabel: 'VAT' }), g({ amount: 50, tax: 1 })]);
    expect(block.labels.map((r) => r.label)).toEqual(['VAT', 'Tax']);
  });

  it('takes labels from business tax only', () => {
    const groups = [
      g({ amount: 100, tax: 13, taxLabel: 'VAT' }),
      g({ bookId: HOME_BOOK_ID, amount: 100, tax: 5, taxLabel: 'Levy' }),
    ];
    expect(only(groups).labels).toEqual([]);
    expect(only(groups, 'home').labels).toEqual([]);
  });
});

describe('taxPeriodTotals Book rows', () => {
  it('lists active business Books in Book order, an archived one with Entries, then Home', () => {
    const block = only([
      g({ bookId: old.id, amount: 565, tax: 65, count: 2 }),
      g({ bookId: HOME_BOOK_ID, amount: 1_130, tax: 130 }),
    ]);
    expect(block.books).toEqual([
      { bookId: shop.id, count: 0, taxCollected: 0, taxPaid: 0, netTax: 0 },
      { bookId: studio.id, count: 0, taxCollected: 0, taxPaid: 0, netTax: 0 },
      { bookId: old.id, count: 2, taxCollected: 0, taxPaid: 65, netTax: -65 },
      { bookId: home.id, count: 1, taxCollected: 0, taxPaid: 130, netTax: null },
    ]);
    expect(block.count).toBe(3);
  });

  it('gives an archived Book no row without an Entry in the period', () => {
    const block = only([g({ amount: 100 })]);
    expect(block.books.map((b) => b.bookId)).toEqual([shop.id, studio.id, home.id]);
  });

  it('lists only the Books in view', () => {
    const groups = [g({ amount: 100 }), g({ bookId: HOME_BOOK_ID, amount: 100 })];
    expect(only(groups, shop.id).books.map((b) => b.bookId)).toEqual([shop.id]);
    expect(only(groups, 'home').books.map((b) => b.bookId)).toEqual([home.id]);
    expect(only(groups, 'business').books.map((b) => b.bookId)).toEqual([shop.id, studio.id]);
  });
});

describe('taxPeriodTotals Category rows', () => {
  it('adds a Category now under another one to its new main Category', () => {
    const block = only([
      g({ categoryId: categoryId('office'), amount: 100 }),
      g({ categoryId: categoryId('paper'), amount: 565, tax: 65 }),
    ]);
    expect(block.categories).toEqual([
      {
        categoryId: categoryId('office'),
        taxedIncome: 0,
        nonTaxedIncome: 0,
        expensesPreTax: 600,
        taxPaid: 65,
      },
    ]);
  });

  it('keeps a row for a Category that is gone', () => {
    const block = only([g({ categoryId: categoryId('lost'), amount: 100 })]);
    expect(block.categories.map((c) => c.categoryId)).toEqual([categoryId('lost')]);
  });

  it('adds up to the figures under All, with no Home row in them', () => {
    const block = only([
      g({ ...income, amount: 11_300, tax: 1_300 }),
      g({ ...income, amount: 2_000 }),
      g({ amount: 5_650, tax: 650 }),
      g({ categoryId: categoryId('office'), amount: 400 }),
      g({ categoryId: categoryId('paper'), bookId: HOME_BOOK_ID, amount: 999, tax: 99 }),
    ]);
    const sum = (field: 'taxedIncome' | 'nonTaxedIncome' | 'expensesPreTax' | 'taxPaid') =>
      block.categories.reduce((total, row) => total + Number(row[field]), 0);
    expect(sum('taxedIncome')).toBe(block.figures.taxedIncome);
    expect(sum('nonTaxedIncome')).toBe(block.figures.nonTaxedIncome);
    expect(sum('expensesPreTax')).toBe(block.figures.expensesPreTax);
    expect(sum('taxPaid')).toBe(block.figures.taxPaid);
  });

  it('holds only Home Entries when Home is picked', () => {
    const block = only(
      [
        g({ amount: 565, tax: 65 }),
        g({ categoryId: categoryId('office'), bookId: HOME_BOOK_ID, amount: 113, tax: 13 }),
      ],
      'home',
    );
    expect(block.categories).toEqual([
      {
        categoryId: categoryId('office'),
        taxedIncome: 0,
        nonTaxedIncome: 0,
        expensesPreTax: 100,
        taxPaid: 13,
      },
    ]);
  });
});

describe('netTaxWord', () => {
  it('says which way the net tax goes', () => {
    expect(netTaxWord(1)).toBe('To pay');
    expect(netTaxWord(-1)).toBe('To get back');
    expect(netTaxWord(0)).toBe('Nothing to pay');
  });
});

describe('taxPeriodTotals and the interest of a Loan Payment', () => {
  // A payment of 880.00 posted with 46.67 interest: its group holds the interest only.
  const paid = { kind: 'loan-payment', amount: 4_667 } as const;

  it.each<[string, TaxTotalsGroup, Partial<typeof ZERO>]>([
    ['Borrowed', g(paid), { expensesPreTax: 4_667, totalExpenses: 4_667 }],
    ['Lent', g({ ...income, ...paid }), { nonTaxedIncome: 4_667, totalIncome: 4_667 }],
  ])('shows it as untaxed for a %s Loan', (_name, group, figures) => {
    const block = only([group]);
    expect(block.figures).toEqual({ ...ZERO, ...figures });
    expect(block.labels).toEqual([]);
  });

  it('shows nothing for a payment with no interest and so no Category', () => {
    expect(
      totals([g({ kind: 'loan-payment', categoryKind: null, categoryId: null, amount: 88_000 })]),
    ).toEqual([]);
  });
});
