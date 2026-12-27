import type { CurrencyCode, FiledFigure, MinorUnits, TotalAmount } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  type FiledMoney,
  filedLines,
  figuresDiffer,
  keepTodayLabel,
  keptLines,
} from '../model/filed-lines';

const figure = (currency: string, collected: number, paid = 0, income = 0): FiledFigure => ({
  currency: currency as CurrencyCode,
  collected: collected as MinorUnits,
  paid: paid as MinorUnits,
  income: income as MinorUnits,
  expenses: 0 as MinorUnits,
});
const money: FiledMoney = {
  main: 'CAD' as CurrencyCode,
  format: (currency, amount: TotalAmount) => `${currency} ${String(amount)}`,
};
const cad = figure('CAD', 15000, 3000, 100000);

describe('filedLines', () => {
  it('says the net tax always and the other figures only when they differ', () => {
    expect(filedLines([cad], [cad], money)).toEqual(['Net tax: filed CAD 12000']);
    expect(filedLines([cad], [figure('CAD', 16400, 3000, 110000)], money)).toEqual([
      'Net tax: filed CAD 12000, now CAD 13400',
      'Tax collected: filed CAD 15000, now CAD 16400',
      'Income (pre-tax): filed CAD 100000, now CAD 110000',
    ]);
  });

  it('reads a currency new since, or gone, as zero on the other side', () => {
    expect(filedLines([figure('CAD', 2000)], [figure('JPY', 30)], money)).toEqual([
      'Net tax: filed CAD 2000, now CAD 0',
      'Tax collected: filed CAD 2000, now CAD 0',
      'Net tax: filed JPY 0, now JPY 30',
      'Tax collected: filed JPY 0, now JPY 30',
    ]);
  });

  it('adds no Main Currency line when today holds other currencies', () => {
    expect(filedLines([], [figure('JPY', 30)], money)).toEqual([
      'Net tax: filed JPY 0, now JPY 30',
      'Tax collected: filed JPY 0, now JPY 30',
    ]);
  });

  it('reads nothing at all as zero in the Main Currency, everywhere', () => {
    expect(filedLines([], [], money)).toEqual(['Net tax: filed CAD 0']);
    expect(filedLines([], null, money)).toEqual(['Net tax: filed CAD 0']);
    expect(keptLines([], money)).toEqual(['Kept with this filing: Net tax CAD 0']);
    expect(keepTodayLabel([], money)).toBe("Keep today's figures: net tax CAD 0");
  });

  it('keeps the minus of a net to get back', () => {
    expect(keptLines([figure('CAD', 0, 650)], money)).toEqual([
      'Kept with this filing: Net tax CAD -650',
    ]);
  });

  it('repeats the window line per currency and joins them in the tick box', () => {
    const two = [cad, figure('PTS', 5)];
    expect(keptLines(two, money)).toEqual([
      'Kept with this filing: Net tax CAD 12000',
      'Kept with this filing: Net tax PTS 5',
    ]);
    expect(keepTodayLabel(two, money)).toBe("Keep today's figures: net tax CAD 12000, PTS 5");
  });
});

describe('figuresDiffer', () => {
  const jpy = figure('JPY', 30);

  it('is false for the same figures in any order', () => {
    expect(figuresDiffer([cad, jpy], [jpy, cad])).toBe(false);
    expect(figuresDiffer([], [])).toBe(false);
  });

  it.each([
    ['none are kept', null, []],
    ['a currency is new', [], [jpy]],
    ['a currency is gone', [jpy], []],
    ['one currency took the place of another', [cad], [jpy]],
    ['only the income changed', [cad], [figure('CAD', 15000, 3000, 1)]],
  ])('is true when %s', (_, kept, now) => {
    expect(figuresDiffer(kept, now)).toBe(true);
  });
});
