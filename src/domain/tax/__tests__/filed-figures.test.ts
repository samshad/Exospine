import { describe, expect, it } from 'vitest';

import {
  type CurrencyCode,
  type FiledFigures,
  filedFiguresOf,
  filedFiguresText,
  filedNetTax,
  HOME_BOOK_ID,
  MAX_MINOR_UNITS,
  type MinorUnits,
  parseFiledFiguresText,
  TOO_LARGE,
  type TaxPeriodBlock,
  taxPeriodTotals,
  type TotalAmount,
} from '../..';
import { EUR } from '../../__tests__/standard-entry-fixtures';
import { BOOKS, CATEGORIES, g, income, old } from './tax-period-fixtures';

interface Amounts {
  readonly collected?: TotalAmount;
  readonly paid?: TotalAmount;
  readonly taxed?: TotalAmount;
  readonly untaxed?: TotalAmount;
  readonly expenses?: TotalAmount;
}

/** A block of `taxPeriodTotals` with only what the kept figures read. */
function block(currency: string, amounts: Amounts, rows = [{ home: false, count: 1 }]) {
  const { collected = 0, paid = 0, taxed = 0, untaxed = 0, expenses = 0 } = amounts;
  return {
    currency,
    figures: {
      taxCollected: collected,
      taxPaid: paid,
      taxedIncome: taxed,
      nonTaxedIncome: untaxed,
      expensesPreTax: expenses,
    },
    books: rows.map(({ home, count }) => ({ bookId: home ? HOME_BOOK_ID : 'studio', count })),
  } as unknown as TaxPeriodBlock;
}

const figure = (currency: string, collected: number, paid: number) => ({
  currency: currency as CurrencyCode,
  collected: collected as MinorUnits,
  paid: paid as MinorUnits,
  income: 100_000 as MinorUnits,
  expenses: 20_000 as MinorUnits,
});

describe('filedFiguresOf', () => {
  it('keeps collected, paid, and income and expenses before tax, one item per currency', () => {
    const amounts = { collected: 15_000, paid: 3_000, taxed: 90_000, untaxed: 10_000 };
    expect(filedFiguresOf([block('CAD', { ...amounts, expenses: 20_000 })])).toEqual([
      figure('CAD', 15_000, 3_000),
    ]);
  });

  it('keeps JPY, BHD and a Custom Currency in their own whole minor units', () => {
    const blocks = ['BHD', 'JPY', 'PTS'].map((code) => block(code, { collected: 1_250 }));
    expect(filedFiguresOf(blocks)?.map((f) => [f.currency, f.collected])).toEqual([
      ['BHD', 1_250],
      ['JPY', 1_250],
      ['PTS', 1_250],
    ]);
  });

  it('leaves out a currency that only Home holds, too large or not', () => {
    const homeOnly = [
      { home: false, count: 0 },
      { home: true, count: 2 },
    ];
    const blocks = [block('CAD', { collected: 100 }), block('EUR', { paid: TOO_LARGE }, homeOnly)];
    expect(filedFiguresOf(blocks)?.map((f) => f.currency)).toEqual(['CAD']);
  });

  it('takes the Business side of the real report, before tax, without Home', () => {
    const groups = [
      g({ ...income, amount: 11_300, tax: 1_300 }),
      g({ ...income, amount: 5_000 }),
      g({ amount: 2_260, tax: 260, bookId: old.id }),
      g({ amount: 1_130, tax: 130, bookId: HOME_BOOK_ID }),
      g({ amount: 1_130, tax: 130, bookId: HOME_BOOK_ID, currency: EUR }),
    ];
    const kept = [
      { currency: 'USD', collected: 1_300, paid: 260, income: 15_000, expenses: 2_000 },
    ];
    for (const pick of ['all', 'business'] as const)
      expect(filedFiguresOf(taxPeriodTotals(groups, pick, BOOKS, CATEGORIES))).toEqual(kept);
  });

  it('is an empty list when there is nothing', () => {
    expect(filedFiguresOf([])).toEqual([]);
  });

  it.each(['collected', 'paid', 'taxed', 'expenses'] as const)(
    'is null as a whole when %s is too large to be exact',
    (part) => {
      const blocks = [block('CAD', {}), block('USD', { [part]: TOO_LARGE })];
      expect(filedFiguresOf(blocks)).toBeNull();
    },
  );

  it('is null when income before tax only overflows as a sum', () => {
    const both = { taxed: MAX_MINOR_UNITS, untaxed: 1 };
    expect(filedFiguresOf([block('CAD', both)])).toBeNull();
  });
});

describe('the kept text', () => {
  const figures: FiledFigures = [figure('CAD', 15_000, 3_000), figure('PTS', -5, 7)];

  it('reads back what it wrote, and keeps null and an empty list apart', () => {
    expect(parseFiledFiguresText(filedFiguresText(figures))).toEqual(figures);
    expect([filedFiguresText(null), filedFiguresText([])]).toEqual([null, '[]']);
    expect([parseFiledFiguresText(null), parseFiledFiguresText('[]')]).toEqual([null, []]);
  });

  it('works the net out from collected and paid', () => {
    expect(figures.map(filedNetTax)).toEqual([12_000, -12]);
  });

  const item = '"currency":"CAD","collected":1,"paid":2,"income":3';
  it.each([
    ['broken JSON', '[{'],
    ['not a list', `{${item},"expenses":4}`],
    ['a missing field', `[{${item}}]`],
    ['a wrong field', `[{${item},"expenses":"4"}]`],
    ['a fraction', `[{${item},"expenses":4.5}]`],
    ['a number that is not exact', `[{${item},"expenses":9007199254740993}]`],
    ['a code that is none', `[{${item.replace('CAD', 'C$')},"expenses":4}]`],
    ['the same currency twice', `[{${item},"expenses":4},{${item},"expenses":4}]`],
    ['one bad item beside a good one', `[{${item},"expenses":4},null]`],
  ])('is null for %s', (_, text) => {
    expect(parseFiledFiguresText(text)).toBeNull();
  });
});
