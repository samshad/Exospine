import { testBook } from '@/db/testing';
import { testTaxFiling } from '@/db/testing/tax-filing-fixture';
import {
  type BookId,
  type CivilDate,
  type Period,
  periodOf,
  quarterOf,
  taxPeriodTiles,
  type TaxTotalsGroup,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { periodStatusesOf, statusLineOf } from '../model/tax-report-filings';

const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });

/** A group of the Book with tax in the month beginning `month`; nothing else of it is read. */
const taxedIn = (month: string): TaxTotalsGroup =>
  ({ bookId: SHOP.id, month: month as CivilDate }) as TaxTotalsGroup;

const filed = (id: string, from: string, to: string) =>
  testTaxFiling(id, { periodStart: from as CivilDate, periodEnd: to as CivilDate });

const on = (...filings: ReturnType<typeof filed>[]) => ({
  pick: 'business' as const,
  books: [SHOP],
  filings,
});

const tiles = taxPeriodTiles(2026);
const january = periodOf('month', '2026-01-01' as CivilDate);
const february = periodOf('month', '2026-02-01' as CivilDate);
const q1 = quarterOf('2026-01-01' as CivilDate);
const q2 = quarterOf('2026-04-01' as CivilDate);

describe('periodStatusesOf', () => {
  const year = ['2026-01-01', '2026-02-01', '2026-04-01'].map(taxedIn);

  it('reads a month, a quarter and the year from one year of groups', () => {
    const statuses = periodStatusesOf(
      on(filed('jan', '2026-01-01', '2026-01-31')),
      { period: q2, endDays: [] },
      year,
    );
    expect([january, february, q1, tiles.year].map(statuses.tile)).toEqual([
      'filed',
      'none',
      'partly-filed',
      'partly-filed',
    ]);
  });

  it('counts a Book in a tile only when its tax lies inside that tile', () => {
    const consulting = testBook({ id: 'consulting' as BookId, name: 'Consulting', sortOrder: 2 });
    const shopQ1 = testTaxFiling('shop', {
      bookId: SHOP.id,
      periodStart: '2026-01-01' as CivilDate,
      periodEnd: '2026-03-31' as CivilDate,
    });
    // Consulting has tax in April only, so it does not hold Q1 back.
    const statuses = periodStatusesOf(
      { pick: 'business', books: [SHOP, consulting], filings: [shopQ1] },
      { period: q2, endDays: [] },
      [{ ...taxedIn('2026-04-01'), bookId: consulting.id }],
    );
    expect(statuses.tile(q1)).toBe('filed');
  });

  it('counts a Book in a tile from its first tax on', () => {
    const consulting = testBook({ id: 'consulting' as BookId, name: 'Consulting', sortOrder: 2 });
    const shopQ2 = testTaxFiling('shop', {
      bookId: SHOP.id,
      periodStart: '2026-04-01' as CivilDate,
      periodEnd: '2026-06-30' as CivilDate,
    });
    // Consulting has tax in February only, and still holds Q2 back.
    const statuses = periodStatusesOf(
      { pick: 'business', books: [SHOP, consulting], filings: [shopQ2] },
      { period: q1, endDays: [] },
      [{ ...taxedIn('2026-02-01'), bookId: consulting.id }],
    );
    expect(statuses.tile(q2)).toBe('partly-filed');
  });

  it('takes the chosen dates from their own read, also when they begin inside a month', () => {
    const custom: Period = {
      kind: 'custom',
      from: '2026-01-15' as CivilDate,
      to: '2026-01-31' as CivilDate,
    };
    const consulting = testBook({ id: 'consulting' as BookId, name: 'Consulting', sortOrder: 2 });
    const both = {
      pick: 'business' as const,
      books: [SHOP, consulting],
      filings: [
        testTaxFiling('shop', {
          bookId: SHOP.id,
          periodStart: '2026-01-15' as CivilDate,
          periodEnd: '2026-01-31' as CivilDate,
        }),
      ],
    };
    // Consulting has tax in those days: its group is dated on the first of the month.
    const taxed = [{ ...taxedIn('2026-01-01'), bookId: consulting.id }];
    expect(periodStatusesOf(both, { period: custom, endDays: taxed }, []).chosen).toBe(
      'partly-filed',
    );
    expect(periodStatusesOf(both, { period: custom, endDays: [] }, taxed).chosen).toBe('filed');
  });

  it('shows the chosen period answer on the tile that is the chosen period', () => {
    const consulting = testBook({ id: 'consulting' as BookId, name: 'Consulting', sortOrder: 2 });
    const both = {
      pick: 'business' as const,
      books: [SHOP, consulting],
      filings: [
        testTaxFiling('shop', {
          bookId: SHOP.id,
          periodStart: '2026-01-01' as CivilDate,
          periodEnd: '2026-03-31' as CivilDate,
        }),
      ],
    };
    const taxed = [{ ...taxedIn('2026-01-01'), bookId: consulting.id }];
    const statuses = periodStatusesOf(both, { period: q1, endDays: taxed }, []);
    expect(statuses.chosen).toBe('partly-filed');
    expect(statuses.tile(q1)).toBe('partly-filed');
  });
});

describe('statusLineOf', () => {
  it('names the period, with its status when it has one', () => {
    expect(statusLineOf(q1, 'filed')).toBe('Q1 2026, Filed');
    expect(statusLineOf(q1, 'partly-filed')).toBe('Q1 2026, Partly filed');
    expect(statusLineOf(q1, 'none')).toBe('Q1 2026');
    expect(statusLineOf(q1, null)).toBe('');
  });

  it('names custom dates that are a whole quarter as the quarter', () => {
    const custom: Period = {
      kind: 'custom',
      from: '2026-01-01' as CivilDate,
      to: '2026-03-31' as CivilDate,
    };
    expect(statusLineOf(custom, 'none')).toBe('Q1 2026');
  });
});
