import { testBook, testCategory } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  type CurrencyCode,
  DEFAULT_MARKS,
  HOME_BOOK_ID,
  isTooLarge,
  type TaxPeriodBlock,
  TOO_LARGE,
  type TotalAmount,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import type { BreakdownNames } from '../model/breakdown-view';
import { byBookRows, breakdownRows } from '../model/tax-report-breakdowns';
import { taxSplits } from '../model/tax-report-charts';
import { taxFiguresTooLarge, type TaxSectionShape } from '../model/tax-report-tiles';

const cents = (value: number) => value as TotalAmount;
const format = (amount: TotalAmount) => (isTooLarge(amount) ? 'big' : String(amount));

const FIGURES: TaxPeriodBlock['figures'] = {
  taxedIncome: cents(10000),
  nonTaxedIncome: cents(500),
  totalIncome: cents(11800),
  expensesPreTax: cents(5000),
  totalExpenses: cents(5650),
  taxCollected: cents(1300),
  taxPaid: cents(650),
  netTax: cents(650),
};

const block = (over: Partial<TaxPeriodBlock> = {}): TaxPeriodBlock => ({
  currency: 'CAD' as CurrencyCode,
  figures: FIGURES,
  home: { taxCollected: cents(0), taxPaid: cents(0) },
  labels: [],
  books: [],
  categories: [],
  count: 1,
  ...over,
});

const figures = (over: Partial<TaxPeriodBlock['figures']>) => ({ ...FIGURES, ...over });

const RETURN: TaxSectionShape = { showsReturn: true, showsHome: true };
const HOME_ONLY: TaxSectionShape = { showsReturn: false, showsHome: true };

const splits = (over: Partial<TaxPeriodBlock['figures']> = {}, shape = RETURN) =>
  taxSplits(figures(over), shape, format);
const tooLargeValue: TotalAmount = TOO_LARGE;

describe('Tax Report charts', () => {
  it('splits income into taxed and non-taxed, with the total as text', () => {
    const [income] = splits();

    expect(income).toMatchObject({
      title: 'Income',
      emptyText: null,
      drawsRing: true,
      line: 'Total income: 11800',
    });
    expect(income?.parts.map((p) => [p.label, p.amountText, p.value])).toEqual([
      ['Taxed income (pre-tax)', '10000', 10000],
      ['Non-taxed income', '500', 500],
    ]);
  });

  it('says there is no income in place of the chart', () => {
    const none = { taxedIncome: cents(0), nonTaxedIncome: cents(0), totalIncome: cents(0) };

    expect(splits(none)[0]?.emptyText).toBe('No income to split in this period.');
  });

  it('keeps the figures, with no ring, when the income is all tax', () => {
    const allTax = { taxedIncome: cents(0), nonTaxedIncome: cents(0), totalIncome: cents(1300) };

    expect(splits(allTax)[0]).toMatchObject({
      emptyText: null,
      drawsRing: false,
      line: 'Total income: 1300',
    });
  });

  it.each([
    ['negative', cents(-500)],
    ['too large', tooLargeValue],
  ])('draws no ring when a part is %s, and keeps both figures', (_, part) => {
    const [income] = splits({ nonTaxedIncome: part });

    expect(income).toMatchObject({ drawsRing: false, emptyText: null });
    expect(income?.parts.map((p) => p.label)).toHaveLength(2);
  });

  it.each([
    [cents(650), 'To pay 650'],
    [cents(-650), 'To get back 650'],
    [cents(0), 'Nothing to pay'],
  ])('words a net tax of %d', (netTax, line) => {
    expect(splits({ netTax })[1]).toMatchObject({ title: 'Net tax', line });
  });

  it('has no line for a net tax too large to word', () => {
    expect(splits({ netTax: tooLargeValue })[1]?.line).toBeNull();
  });

  it('draws no ring when nothing was collected or paid', () => {
    expect(splits({ taxCollected: cents(0), taxPaid: cents(0) })[1]?.drawsRing).toBe(false);
  });

  it('has no Net tax chart for Home', () => {
    expect(splits({}, HOME_ONLY).map((split) => split.title)).toEqual(['Income']);
  });
});

const category = (id: string, name: string) => testCategory({ id: id as CategoryId, name });
const NAMES: BreakdownNames = {
  categories: [category('a', 'Apples'), category('b', 'Bikes'), category('z', 'Zebra')],
  accounts: [],
  books: [testBook({ id: 'shop' as BookId, name: 'Shop' })],
  marks: DEFAULT_MARKS,
  groupBy: 'main-category',
};

const row = (categoryId: string, over: Partial<TaxPeriodBlock['categories'][number]> = {}) => ({
  categoryId: categoryId as CategoryId,
  taxedIncome: cents(0),
  nonTaxedIncome: cents(0),
  expensesPreTax: cents(0),
  taxPaid: cents(0),
  ...over,
});

const shown = (categories: TaxPeriodBlock['categories']) =>
  breakdownRows(block({ categories }), NAMES, format, true);

describe('Tax Report breakdowns', () => {
  it('lists the three figures of each side, with no Category rows while the switch is off', () => {
    const rows = breakdownRows(
      block({ categories: [row('a', { taxedIncome: cents(1) })] }),
      NAMES,
      format,
      false,
    );

    expect(rows.map((r) => [r.label, r.figures.map((f) => `${f.term} ${f.value}`)])).toEqual([
      [
        'Income breakdown',
        ['Taxed income (pre-tax) 10000', 'Non-taxed income 500', 'Total income 11800'],
      ],
      ['Expense breakdown', ['Expenses (pre-tax) 5000', 'Tax paid 650', 'Total expenses 5650']],
    ]);
    expect(rows.every((r) => r.children === undefined)).toBe(true);
  });

  it('gives each side only the Categories and parts that are not zero', () => {
    const [income, expense] = shown([
      row('a', { taxedIncome: cents(200) }),
      row('b', { expensesPreTax: cents(300) }),
    ]);

    expect(income?.children?.map((r) => [r.label, r.figures.map((f) => f.term)])).toEqual([
      ['Apples', ['Taxed income (pre-tax)']],
    ]);
    expect(expense?.children?.map((r) => [r.label, r.figures.map((f) => f.term)])).toEqual([
      ['Bikes', ['Expenses (pre-tax)']],
    ]);
  });

  it('sorts by money moved, then A to Z, with a deleted Category last', () => {
    const [income] = shown([
      row('gone', { taxedIncome: cents(900) }),
      row('z', { taxedIncome: cents(100) }),
      row('b', { taxedIncome: cents(-300) }),
      row('a', { nonTaxedIncome: cents(100) }),
    ]);

    expect(income?.children?.map((r) => r.label)).toEqual([
      'Bikes',
      'Apples',
      'Zebra',
      'Deleted category',
    ]);
  });

  it('puts a too large Category first', () => {
    const [income] = shown([
      row('a', { taxedIncome: cents(900) }),
      row('z', { taxedIncome: tooLargeValue }),
    ]);

    expect(income?.children?.map((r) => r.label)).toEqual(['Zebra', 'Apples']);
  });

  it('names each Book and leaves Home without a net tax', () => {
    const figures = { taxCollected: cents(1300), taxPaid: cents(650) };
    const rows = byBookRows(
      block({
        books: [
          { bookId: 'shop' as BookId, count: 1234, ...figures, netTax: cents(650) },
          { bookId: HOME_BOOK_ID, count: 1, ...figures, netTax: null },
        ],
      }),
      NAMES,
      format,
    );

    expect(rows.map((r) => [r.label, r.figures.map((f) => `${f.term} ${f.value}`)])).toEqual([
      ['Shop', ['Entries 1,234', 'Tax collected 1300', 'Tax paid 650', 'Net tax 650']],
      ['Home', ['Entries 1', 'Tax collected 1300', 'Tax paid 650']],
    ]);
  });
});

describe('Tax Report figures too large beyond the tiles', () => {
  const huge = tooLargeValue;
  const bookRow = {
    bookId: HOME_BOOK_ID,
    count: 1,
    taxCollected: cents(0),
    taxPaid: cents(0),
    netTax: null,
  };

  it.each<[string, Partial<TaxPeriodBlock>]>([
    ['taxed income', { figures: figures({ taxedIncome: huge }) }],
    ['non-taxed income', { figures: figures({ nonTaxedIncome: huge }) }],
    ['total income', { figures: figures({ totalIncome: huge }) }],
    ['expenses before tax', { figures: figures({ expensesPreTax: huge }) }],
    ['total expenses', { figures: figures({ totalExpenses: huge }) }],
    ['a Book', { books: [{ ...bookRow, taxCollected: huge }] }],
  ])('counts %s', (_, over) => {
    expect(taxFiguresTooLarge([block(over)], HOME_ONLY, false)).toBe(true);
  });

  it('counts a Category figure only while its row is on screen', () => {
    const blocks = [block({ categories: [row('a', { expensesPreTax: huge })] })];

    expect(taxFiguresTooLarge(blocks, RETURN, false)).toBe(false);
    expect(taxFiguresTooLarge(blocks, RETURN, true)).toBe(true);
  });
});
