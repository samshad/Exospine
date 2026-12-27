import { describe, expect, it } from 'vitest';

import {
  type BookId,
  buildDeleteBundle,
  type CivilDate,
  checkRestore,
  type RecentlyDeletedItem,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
} from '../..';
import { book, ctx, NOW } from './fixtures';

const studio = book('studio', { name: 'Design Studio' });
const shop = book('shop', { name: 'Corner Shop' });

const filing = (id: string, over: Partial<TaxFiling> = {}): TaxFiling => ({
  id: id as TaxFilingId,
  periodStart: '2026-01-01' as CivilDate,
  periodEnd: '2026-03-31' as CivilDate,
  filedOn: '2026-04-15' as CivilDate,
  taxLabel: null,
  bookId: studio.id,
  note: 'Sent online',
  filedFigures: null,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(5_000),
  ...over,
});

const deleted = (record: TaxFiling, bookName: string | null) =>
  buildDeleteBundle([{ type: 'tax-filing', filing: record, bookName }], NOW, 'g1');

function filingItem(record: TaxFiling = filing('q1')): RecentlyDeletedItem {
  const [item] = deleted(record, 'Design Studio').items;
  if (item === undefined) throw new Error('fixture');
  return item;
}

const check = (record: TaxFiling, over: Parameters<typeof ctx>[0] = {}) =>
  checkRestore(filingItem(record), ctx({ books: [studio, shop], ...over }));

describe('Tax Filing item', () => {
  it('is titled by its period and Book, names the Book only, with one tax_filings marker (story 82)', () => {
    const record = filing('q1');
    const bundle = deleted(record, 'Design Studio');

    expect(bundle.items).toHaveLength(1);
    expect(bundle.items[0]).toMatchObject({
      id: 'g1:q1',
      itemType: 'tax-filing',
      itemId: 'q1',
      title: 'Q1 2026 · Design Studio',
      amountMinor: null,
      currency: null,
      entryDate: null,
      accountIds: [],
      categoryIds: [],
      bookIds: ['studio'],
    });
    expect(bundle.items[0]?.payload).toEqual({ type: 'tax-filing', filing: record });
    expect(bundle.markers).toEqual([
      { id: 'g1:tax_filings:q1', tableName: 'tax_filings', rowId: 'q1', deletedAt: NOW },
    ]);
  });

  it('is titled by the period alone for all business Books, and names no Book', () => {
    const [item] = deleted(filing('q1', { bookId: null }), null).items;
    expect(item).toMatchObject({ title: 'Q1 2026', bookIds: [] });
  });

  it('is titled by the period alone when the Book has no name to show', () => {
    const [item] = deleted(filing('q1'), null).items;
    expect(item).toMatchObject({ title: 'Q1 2026', bookIds: ['studio'] });
  });

  it('is titled by the dates of a custom range', () => {
    const custom = filing('c', {
      periodStart: '2026-03-25' as CivilDate,
      periodEnd: '2026-04-24' as CivilDate,
    });
    const [item] = deleted(custom, 'Design Studio').items;
    expect(item?.title).toBe('Mar 25, 2026 – Apr 24, 2026 · Design Studio');
  });
});

describe('Tax Filing restore check', () => {
  const refused = { kind: 'period-already-filed' };

  it('is refused when the same return is on record again (story 84)', () => {
    expect(check(filing('q1'), { taxFilings: [filing('again')] })).toEqual(refused);
  });

  it('takes all business Books and the only business Book as one return (U18)', () => {
    const live = filing('again', { bookId: null });
    expect(check(filing('q1'), { books: [studio], taxFilings: [live] })).toEqual(refused);
    expect(check(filing('q1'), { taxFilings: [live] })).toEqual({ kind: 'ok' });
  });

  it('is not refused by a filing that only overlaps, or has another label or Book', () => {
    const taxFilings = [
      filing('year', { periodEnd: '2026-12-31' as CivilDate }),
      filing('gst', { taxLabel: 'GST' }),
      filing('shop', { bookId: shop.id }),
    ];
    expect(check(filing('q1'), { taxFilings })).toEqual({ kind: 'ok' });
  });

  it('passes for an archived Book and for all business Books (story 87)', () => {
    expect(check(filing('q1'), { books: [{ ...studio, isArchived: true }] })).toEqual({
      kind: 'ok',
    });
    expect(check(filing('q1', { bookId: null }), { books: [] })).toEqual({ kind: 'ok' });
  });

  it('is refused when its Book is gone for good', () => {
    expect(check(filing('q1', { bookId: 'gone' as BookId }))).toEqual({
      kind: 'parent-gone',
      parent: 'book',
    });
  });

  it('says to restore the Book first when the Book is in Recently Deleted', () => {
    const [binnedBook] = buildDeleteBundle([{ type: 'book', book: studio }], NOW, 'g2').items;
    if (binnedBook === undefined) throw new Error('fixture');
    expect(check(filing('q1'), { books: [shop], bin: [binnedBook] })).toEqual({
      kind: 'parent-in-recently-deleted',
      parent: 'book',
    });
  });

  it('gives the same-return reason before the missing Book', () => {
    const gone = 'gone' as BookId;
    expect(
      check(filing('q1', { bookId: gone }), { taxFilings: [filing('again', { bookId: gone })] }),
    ).toEqual(refused);
  });
});
