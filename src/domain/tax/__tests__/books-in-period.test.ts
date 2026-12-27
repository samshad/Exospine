import { describe, expect, it } from 'vitest';

import {
  countedBooks,
  customPeriod,
  quarterOf,
  taxedUpTo,
  type DateRange,
  type Period,
  type TaxFiling,
} from '../..';
import { filing } from './tax-filing-fixture';
import { date, shop, studio } from './tax-period-fixtures';

const group = (bookId: typeof shop.id, month: string) => ({ bookId, month: date(month) });
const range = (period: Period): DateRange => {
  if (period.from === null) throw new Error('a bounded period');
  return period;
};
const quarter = (first: string) => range(quarterOf(date(first)));
const Q2 = quarter('2026-04-01');
const Q3 = quarter('2026-07-01');
const Q4 = quarter('2026-10-01');

const counted = (
  period: DateRange,
  filings: readonly TaxFiling[],
  taxed: readonly (typeof shop.id)[] = [],
  inView = [shop.id, studio.id],
) => countedBooks({ period, inView, filings, taxed });

describe('taxedUpTo', () => {
  const groups = [group(shop.id, '2026-02-01'), group(studio.id, '2026-08-01')];

  it('gives each Book with tax up to the month, once', () => {
    const twice = [...groups, group(shop.id, '2026-03-01')];
    expect(taxedUpTo(twice, date('2026-07-31'))).toEqual([shop.id]);
    expect(taxedUpTo(twice, date('2026-08-31'))).toEqual([shop.id, studio.id]);
  });

  it('keeps a Book that had tax once, in every later period', () => {
    expect(taxedUpTo(groups, date('2030-12-31'))).toEqual([shop.id, studio.id]);
  });

  it('takes the month of the last day from the days read for it', () => {
    // The studio's first tax is on August 20: a period to August 15 does not hold it.
    expect(taxedUpTo(groups, date('2026-08-15'), [])).toEqual([shop.id]);
    expect(taxedUpTo(groups, date('2026-08-20'), [{ bookId: studio.id }])).toEqual([
      shop.id,
      studio.id,
    ]);
  });
});

describe('countedBooks', () => {
  it('counts a Book with tax up to the period', () => {
    expect(counted(Q3, [], [studio.id])).toEqual([studio.id]);
  });

  it.each([
    ['', null],
    [', with a tax label', 'GST'],
  ])('counts a Book from the first day of a filing that names it%s', (_name, taxLabel) => {
    const named = filing('a', '2026-09-30', '2026-12-31', { bookId: studio.id, taxLabel });
    expect(counted(Q3, [named])).toEqual([studio.id]);
    expect(counted(Q4, [named])).toEqual([studio.id]);
    expect(counted(Q2, [named])).toEqual([]);
  });

  it('counts each Book in view for a filing for all Books when none has its own sign', () => {
    const all = filing('a', '2026-04-01', '2026-06-30');
    expect(counted(Q2, [all])).toEqual([shop.id, studio.id]);
    expect(counted(Q3, [all])).toEqual([shop.id, studio.id]);
    expect(counted(Q3, [all], [], [studio.id])).toEqual([studio.id]);
  });

  it('does not count it beside a Book with its own sign', () => {
    const all = filing('a', '2026-04-01', '2026-06-30');
    expect(counted(Q3, [all], [shop.id])).toEqual([shop.id]);
  });

  it('judges that for each period, by its end', () => {
    // Nil returns for Q2, first tax of the studio only in Q4: the taxed list of Q3 is empty.
    const all = filing('a', '2026-04-01', '2026-06-30');
    const taxed = [group(studio.id, '2026-10-01')];
    const inQ = (period: DateRange) => counted(period, [all], taxedUpTo(taxed, period.to));
    expect(inQ(Q3)).toEqual([shop.id, studio.id]);
    expect(inQ(Q4)).toEqual([studio.id]);
  });

  it('counts nothing for a filing for all Books that begins after the period', () => {
    expect(counted(Q2, [filing('a', '2026-07-01', '2026-09-30')])).toEqual([]);
  });

  it('counts by days for custom dates', () => {
    const custom = range(
      customPeriod(date('2026-08-01'), date('2026-08-15')) ?? quarterOf(Q3.from),
    );
    const groups = [group(shop.id, '2026-07-01'), group(studio.id, '2026-08-01')];
    expect(counted(custom, [], taxedUpTo(groups, custom.to, []))).toEqual([shop.id]);
  });
});
