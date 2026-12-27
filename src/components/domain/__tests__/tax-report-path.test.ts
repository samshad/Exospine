import { type CivilDate, customPeriod, type Period, periodOf, quarterOf } from '@/domain';
import { describe, expect, it } from 'vitest';

import { periodFromParam } from '../period/period-param';
import { taxReportPath, taxReportSearch } from '../tax/tax-report-path';

const TODAY = '2026-12-23' as CivilDate;
const DAY = '2026-08-10' as CivilDate;

function custom(from: string, to: string): Period {
  const period = customPeriod(from as CivilDate, to as CivilDate);
  if (period === null) throw new Error('the dates are the wrong way round');
  return period;
}

const PERIODS: readonly (readonly [string, Period])[] = [
  ['a month', periodOf('month', DAY)],
  ['a quarter', quarterOf(DAY)],
  ['a year', periodOf('year', DAY)],
  ['custom dates', custom('2025-11-15', '2026-02-14')],
];

describe('the address of the Tax Report', () => {
  describe.each(PERIODS)('%s', (_name, period) => {
    it.each(['shop', null])('reads back with the Book %s', (book) => {
      const query = new URLSearchParams(taxReportSearch(period, book, TODAY));
      expect(periodFromParam(query.get('period'), 1, TODAY)).toEqual(period);
      expect(query.get('book')).toBe(book);
    });
  });

  it('is written period first, then the Book', () => {
    expect(taxReportSearch(quarterOf(DAY), 'shop', TODAY)).toBe('?period=2026-Q3&book=shop');
    expect(taxReportSearch(quarterOf(DAY), null, TODAY)).toBe('?period=2026-Q3');
  });

  it('is the Tax Report path with the same search', () => {
    expect(taxReportPath(quarterOf(DAY), 'shop', TODAY)).toBe(
      '/reports/tax?period=2026-Q3&book=shop',
    );
    expect(taxReportPath(quarterOf(DAY), null, TODAY)).toBe('/reports/tax?period=2026-Q3');
  });
});
