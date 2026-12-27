import { describe, expect, it } from 'vitest';

import { entryDefaults, type Entry, type EntryId, touchedFilings, utcMillis } from '../..';
import { day, USD } from '../../__tests__/standard-entry-fixtures';
import { money as m } from '../../budgets/__tests__/budget-fixtures';
import { filing } from './tax-filing-fixture';
import { BOOKS, CATEGORIES, rate, shop, studio } from './tax-period-fixtures';

const april = filing('april', '2026-04-01', '2026-04-30');

const start: Entry = {
  id: 'start' as EntryId,
  accountId: null,
  categoryId: null,
  subcategoryId: null,
  kind: 'loan-principal',
  direction: 'inflow',
  status: 'posted',
  amount: m(115000),
  currency: USD,
  occurredOn: day('2026-04-10'),
  title: 'Equipment',
  note: '',
  bookId: shop.id,
  ...entryDefaults(utcMillis(1000)),
  taxRate: rate('15'),
  taxAmount: m(15000),
};

const starts = new Set<EntryId>([start.id]);
const none = new Set<EntryId>();

const ask = (
  after: Entry,
  financed: { before: ReadonlySet<EntryId>; after: ReadonlySet<EntryId> } | undefined,
  before: Entry = start,
) =>
  touchedFilings({
    before: [before],
    after: [after],
    filings: [april],
    books: BOOKS,
    categories: CATEGORIES,
    ...(financed === undefined ? {} : { financed }),
  });

describe('the filed-return question on a financed start (#710)', () => {
  const both = { before: starts, after: starts };

  it('asks when the tax, the date or the Book changes, and not for the amount', () => {
    expect(ask({ ...start, taxAmount: m(14000) }, both)?.entries).toBe(1);
    expect(ask({ ...start, occurredOn: day('2026-05-02') }, both)?.entries).toBe(1);
    expect(ask({ ...start, bookId: studio.id }, both)?.entries).toBe(1);
    expect(ask({ ...start, amount: m(1) }, both)).toBeNull();
  });

  it.each<[string, Partial<Entry>]>([
    ['currency', { currency: 'CAD' as Entry['currency'] }],
    ['rate', { taxRate: rate('13') }],
    ['label', { taxLabel: 'HST' }],
  ])('asks when only the %s changes', (_, change) => {
    expect(ask({ ...start, ...change }, both)?.entries).toBe(1);
  });

  it('asks when the row stops being a financed start', () => {
    expect(ask(start, { before: starts, after: none })?.entries).toBe(1);
  });

  it('asks nothing for a Loan row that is no financed start, with tax or without', () => {
    const changed = { ...start, taxAmount: m(1) };
    expect(ask(changed, { before: none, after: none })).toBeNull();
    expect(ask(changed, undefined)).toBeNull();
  });
});
