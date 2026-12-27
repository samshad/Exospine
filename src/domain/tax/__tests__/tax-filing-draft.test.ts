import { describe, expect, it } from 'vitest';

import {
  checkTaxFilingDraft,
  filingBookOf,
  filingNote,
  findSameFiling,
  HOME_BOOK_ID,
  NOTE_MAX,
  sameReturnBooks,
  type Book,
  type TaxFilingDraft,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { bookId } from '../../budgets/__tests__/budget-fixtures';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { filing } from './tax-filing-fixture';

const home = book(HOME_BOOK_ID, { kind: 'personal' });
const shop = book('shop');
const studio = book('studio');
const oldShop = book('old', { isArchived: true });
const shopId = bookId('shop');
const studioId = bookId('studio');
const oldId = bookId('old');

const TWO: readonly Book[] = [home, shop, studio];
const ONE: readonly Book[] = [home, shop];
const ONE_ARCHIVED: readonly Book[] = [home, oldShop];
const ACTIVE_AND_ARCHIVED: readonly Book[] = [home, shop, oldShop];

const DRAFT: TaxFilingDraft = {
  periodStart: day('2026-04-01'),
  periodEnd: day('2026-06-30'),
  bookId: null,
  filedOn: day('2026-07-10'),
  note: '',
};

const check = (over: Partial<TaxFilingDraft> = {}, today = '2026-07-20', isNew = true) =>
  checkTaxFilingDraft(
    { ...DRAFT, ...over },
    { today: day(today), books: ACTIVE_AND_ARCHIVED, isNew },
  );

describe('checkTaxFilingDraft', () => {
  it('passes a complete draft', () => {
    expect(check()).toEqual([]);
  });

  it('refuses a period that starts after it ends', () => {
    const back = { periodStart: day('2026-04-02'), periodEnd: day('2026-04-01') };
    expect(check(back)).toEqual(['period']);
  });

  it('passes a period of one day', () => {
    expect(check({ periodEnd: day('2026-04-01') })).toEqual([]);
  });

  it('refuses a missing filing date', () => {
    expect(check({ filedOn: null })).toEqual(['filed-on']);
  });

  it.each([
    ['the first day of the period', '2026-04-01'],
    ['today', '2026-07-20'],
  ])('passes a filing date on %s', (_name, date) => {
    expect(check({ filedOn: day(date) })).toEqual([]);
  });

  it.each([
    ['the day before the period', '2026-03-31'],
    ['the day after today', '2026-07-21'],
  ])('refuses a filing date on %s', (_name, date) => {
    expect(check({ filedOn: day(date) })).toEqual(['filed-on']);
  });

  it('passes a period that has begun but not ended', () => {
    expect(check({ filedOn: day('2026-05-05') }, '2026-05-05')).toEqual([]);
  });

  it('refuses any filing date for a period that has not begun', () => {
    expect(check({ filedOn: day('2026-03-20') }, '2026-03-20')).toEqual(['filed-on']);
    expect(check({ filedOn: day('2026-04-01') }, '2026-03-20')).toEqual(['filed-on']);
  });

  it.each(['', '  \n '])('passes the blank note %j', (note) => {
    expect(check({ note })).toEqual([]);
  });

  it('takes a note at the limit after trimming', () => {
    expect(check({ note: `  ${'a'.repeat(NOTE_MAX)}  ` })).toEqual([]);
  });

  it('refuses a note over the limit', () => {
    expect(check({ note: 'a'.repeat(NOTE_MAX + 1) })).toEqual(['note-too-long']);
  });

  it('refuses a new filing for an archived Book', () => {
    expect(check({ bookId: oldId })).toEqual(['archived-book']);
  });

  it('lets an existing filing of an archived Book be edited', () => {
    expect(check({ bookId: oldId }, '2026-07-20', false)).toEqual([]);
  });

  it('passes a new filing for an active Book', () => {
    expect(check({ bookId: shopId })).toEqual([]);
  });
});

describe('filingNote', () => {
  it.each(['', '  \n '])('saves %j as no note', (note) => {
    expect(filingNote(note)).toBeNull();
  });

  it('trims the note', () => {
    expect(filingNote('  Ref 123 \n')).toBe('Ref 123');
  });
});

describe('filingBookOf', () => {
  it.each(['all', 'business'] as const)('stores "%s" as all business Books', (pick) => {
    expect(filingBookOf(pick, TWO)).toBeNull();
    expect(filingBookOf(pick, ONE)).toBeNull();
    expect(filingBookOf(pick, ONE_ARCHIVED)).toBeNull();
  });

  it('stores a picked Book by its id when there are two', () => {
    expect(filingBookOf(shopId, TWO)).toBe(shopId);
  });

  it('counts an archived Book as one of the business Books', () => {
    expect(filingBookOf(shopId, ACTIVE_AND_ARCHIVED)).toBe(shopId);
  });

  it('stores all business Books when the picked Book is the only one', () => {
    expect(filingBookOf(shopId, ONE)).toBeNull();
  });

  it('stores all business Books when the only one is archived', () => {
    expect(filingBookOf(oldId, ONE_ARCHIVED)).toBeNull();
  });
});

describe('sameReturnBooks', () => {
  it('keeps null and an id apart with two business Books', () => {
    expect(sameReturnBooks(null, TWO)).toEqual([null]);
    expect(sameReturnBooks(shopId, TWO)).toEqual([shopId]);
  });

  it('counts an archived Book beside an active one', () => {
    expect(sameReturnBooks(null, ACTIVE_AND_ARCHIVED)).toEqual([null]);
    expect(sameReturnBooks(shopId, ACTIVE_AND_ARCHIVED)).toEqual([shopId]);
  });

  it('gives null and the only active Book for null', () => {
    expect(sameReturnBooks(null, ONE)).toEqual([null, shopId]);
  });

  it('gives null and the only active Book for its id', () => {
    expect(sameReturnBooks(shopId, ONE)).toEqual([null, shopId]);
  });

  it('gives null and the only archived Book for null', () => {
    expect(sameReturnBooks(null, ONE_ARCHIVED)).toEqual([null, oldId]);
  });

  it('gives null and the only archived Book for its id', () => {
    expect(sameReturnBooks(oldId, ONE_ARCHIVED)).toEqual([null, oldId]);
  });

  it('keeps a Book that is not the only one by itself', () => {
    expect(sameReturnBooks(studioId, ONE)).toEqual([studioId]);
  });

  it('gives null alone with no business Book', () => {
    expect(sameReturnBooks(null, [home])).toEqual([null]);
  });
});

describe('findSameFiling', () => {
  const q2 = (id: string, over: Parameters<typeof filing>[3] = {}) =>
    filing(id, '2026-04-01', '2026-06-30', over);
  const find = (wanted: ReturnType<typeof q2>, other: ReturnType<typeof q2>, books = TWO) =>
    findSameFiling(wanted, [other], books)?.id ?? null;

  it('finds an equal filing', () => {
    expect(find(q2('new'), q2('old'))).toBe('old');
    expect(find(q2('new', { bookId: shopId }), q2('old', { bookId: shopId }))).toBe('old');
  });

  it('never takes a filing as its own duplicate', () => {
    expect(find(q2('same'), q2('same'))).toBeNull();
    expect(findSameFiling(q2('same'), [q2('same'), q2('twin')], TWO)?.id).toBe('twin');
  });

  it('takes the same dates for another Book as another return', () => {
    expect(find(q2('new', { bookId: shopId }), q2('old', { bookId: studioId }))).toBeNull();
  });

  it('takes null and an id as different returns with two business Books', () => {
    expect(find(q2('new'), q2('old', { bookId: shopId }))).toBeNull();
    expect(find(q2('new', { bookId: shopId }), q2('old'))).toBeNull();
  });

  it('takes the id of the only active Book as the same return as null', () => {
    expect(find(q2('new'), q2('old', { bookId: shopId }), ONE)).toBe('old');
  });

  it('takes null as the same return as the id of the only active Book', () => {
    expect(find(q2('new', { bookId: shopId }), q2('old'), ONE)).toBe('old');
  });

  it('takes the id of the only archived Book as the same return as null', () => {
    expect(find(q2('new'), q2('old', { bookId: oldId }), ONE_ARCHIVED)).toBe('old');
  });

  it('takes null as the same return as the id of the only archived Book', () => {
    expect(find(q2('new', { bookId: oldId }), q2('old'), ONE_ARCHIVED)).toBe('old');
  });

  it('takes another tax label as another return', () => {
    expect(find(q2('new', { taxLabel: 'A' }), q2('old', { taxLabel: 'B' }))).toBeNull();
    expect(find(q2('new'), q2('old', { taxLabel: 'B' }))).toBeNull();
    expect(find(q2('new', { taxLabel: 'A' }), q2('old', { taxLabel: 'A' }))).toBe('old');
  });

  it('reads an empty label as no label', () => {
    expect(find(q2('new'), q2('old', { taxLabel: '' }))).toBe('old');
    expect(find(q2('new', { taxLabel: '' }), q2('old'))).toBe('old');
  });

  it.each([
    ['starts later', '2026-05-01', '2026-06-30'],
    ['ends earlier', '2026-04-01', '2026-04-30'],
    ['holds the period', '2026-01-01', '2026-12-31'],
  ])('does not take a filing that only overlaps: it %s', (_name, from, to) => {
    expect(find(q2('new'), filing('old', from, to))).toBeNull();
  });
});
