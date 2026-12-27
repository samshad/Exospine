import { describe, expect, it } from 'vitest';

import { testEntry } from '../testing';
import {
  MAX_MINOR_UNITS,
  utcMillis,
  taxPaymentPeriods,
  type BookId,
  type CivilDate,
  type CurrencyCode,
  type MinorUnits,
  type FiledFigure,
  type TaxFiling,
  type TaxFilingId,
} from '@/domain';

const figure = (net: number, currency = 'CAD'): FiledFigure => ({
  currency: currency as CurrencyCode,
  collected: Math.max(net, 0) as MinorUnits,
  paid: Math.max(-net, 0) as MinorUnits,
  income: 0 as MinorUnits,
  expenses: 0 as MinorUnits,
});

const filing = (id: string, start: string, end: string, figures: FiledFigure[] | null) =>
  ({
    id: id as TaxFilingId,
    periodStart: start as CivilDate,
    periodEnd: end as CivilDate,
    filedOn: end as CivilDate,
    taxLabel: null,
    bookId: null,
    note: null,
    filedFigures: figures,
    createdAt: utcMillis(0),
    updatedAt: utcMillis(0),
  }) satisfies TaxFiling;

const q1 = (figures: FiledFigure[] | null = [figure(12000)]) =>
  filing('q1', '2026-01-01', '2026-03-31', figures);
const q2 = (figures: FiledFigure[] | null = [figure(12000)]) =>
  filing('q2', '2026-04-01', '2026-06-30', figures);

const list = (
  filings: TaxFiling[],
  {
    amount = 12000,
    date = '2026-07-15',
    currency = 'CAD',
    paid = [] as [string, number, string?][],
    waiting = [] as string[],
    bookId = 'home',
  } = {},
) =>
  taxPaymentPeriods({
    entry: testEntry({
      bookId: bookId as BookId,
      amount: amount as MinorUnits,
      occurredOn: date as CivilDate,
      currency: currency as CurrencyCode,
    }),
    filings,
    paid: new Map(
      paid.map(([id, sum, code = 'CAD']) => [
        id as TaxFilingId,
        [{ currency: code as CurrencyCode, paid: sum }],
      ]),
    ),
    waiting: new Set(waiting as TaxFilingId[]),
  });
const ids = (result: ReturnType<typeof list>) => result.periods.map((one) => one.filing.id);

describe('the periods a tax payment may go to (#706)', () => {
  it('lists tax to pay and unknown figures, newest first, also fully paid ones', () => {
    const found = list(
      [
        filing('refund', '2025-01-01', '2025-03-31', [figure(-500)]),
        filing('nil', '2025-04-01', '2025-06-30', []),
        filing('old', '2025-07-01', '2025-09-30', null),
        q1(),
        q2([figure(-500), figure(100, 'USD')]),
      ],
      { paid: [['q1', 12000]] },
    );
    expect(ids(found)).toEqual(['q2', 'q1', 'old']);
    expect(found.periods[1]?.paid).toEqual([{ currency: 'CAD', paid: 12000 }]);
  });

  it('lists a total too large to show, never ticked, and the later start first', () => {
    const max = MAX_MINOR_UNITS as MinorUnits;
    const large = [{ ...figure(0), collected: max, paid: -MAX_MINOR_UNITS as MinorUnits }];
    const year = filing('year', '2025-04-01', '2026-03-31', large);
    const found = list([year, q1(large)]);
    expect(ids(found)).toEqual(['q1', 'year']);
    expect(found.ticked).toBeNull();
  });

  it.each([12000, 10000])('ticks the one that fits an amount of %i', (amount) => {
    expect(list([q1()], { amount }).ticked).toBe('q1');
  });

  it.each<[string, Parameters<typeof list>[0][number][], Parameters<typeof list>[1]]>([
    ['two fit', [q1(), q2()], {}],
    ['the amount is above what is left', [q1()], { paid: [['q1', 1]] }],
    ['the period has not ended before the date', [q1()], { date: '2026-03-31' }],
    ['another currency', [q1()], { currency: 'USD' }],
    ['the figures are unknown', [q1(null)], {}],
    ['a payment waits', [q1()], { waiting: ['q1'] }],
  ])('ticks nothing when %s', (_, filings, over) => {
    expect(list(filings, over).ticked).toBeNull();
  });

  it('ticks for a business Book only a period that covers it, for Home any', () => {
    const studio = { ...q1(), bookId: 'studio' as BookId };
    const shop = { ...q2(), bookId: 'shop' as BookId };
    expect(list([studio], { bookId: 'shop' }).ticked).toBeNull();
    expect(list([studio, shop], { bookId: 'shop' }).ticked).toBe('q2');
    expect(list([q1(), shop], { bookId: 'shop' }).ticked).toBeNull();
    expect(list([q1(), studio], { bookId: 'shop' }).ticked).toBe('q1');
    expect(list([studio]).ticked).toBe('q1');
    expect(ids(list([studio], { bookId: 'shop' }))).toEqual(['q1']);
  });

  it('ticks by what is left, in currencies of 0 and 3 decimals', () => {
    for (const code of ['JPY', 'KWD']) {
      const only = [q1([figure(1500, code)])];
      const over = { currency: code, paid: [['q1', 500, code] as [string, number, string]] };
      expect(list(only, { ...over, amount: 1000 }).ticked).toBe('q1');
      expect(list(only, { ...over, amount: 1001 }).ticked).toBeNull();
    }
  });
});
