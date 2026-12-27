import { describe, expect, it } from 'vitest';

import {
  type Book,
  type BookId,
  bookOfCopy,
  copyBookName,
  copyTargets,
  copyToAccount,
  defaultCopyTarget,
  duplicateEntry,
  HOME_BOOK_ID,
  openAccountsIn,
  minorUnits,
  parseAccountId,
  parseEntryId,
  utcMillis,
} from '../..';
import { account, day, EUR, standardEntry } from '../../__tests__/standard-entry-fixtures';

const accountId = (text: string) => {
  const parsed = parseAccountId(text);
  if (!parsed.ok) throw new Error('fixture');
  return parsed.value;
};
const newId = (() => {
  const parsed = parseEntryId('copy-1');
  if (!parsed.ok) throw new Error('fixture');
  return parsed.value;
})();
const m = (n: number) => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('amount');
  return r.value;
};
const now = utcMillis(9_000);
const bookOf = (id: string, over: Partial<Book> = {}): Book => ({
  id: id as BookId,
  name: id,
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
  ...over,
});

describe('duplicateEntry', () => {
  const stored = standardEntry({
    occurredOn: day('2026-01-02'),
    timeOfDay: 3600,
    amount: m(1234),
    title: 'Lunch',
    note: 'Soup',
    equivalentAmount: m(900),
    equivalentCurrency: EUR,
  });

  it('makes a new Entry dated today with no time, keeping the rest', () => {
    const result = duplicateEntry(stored, {
      newId,
      today: day('2026-12-12'),
      now,
      accounts: [account()],
      books: [],
      viewedBook: undefined,
    });
    if (!result.ok) throw new Error('expected ok');
    expect(result.value).toMatchObject({
      id: newId,
      occurredOn: day('2026-12-12'),
      timeOfDay: null,
      amount: 1234,
      title: 'Lunch',
      note: 'Soup',
      accountId: stored.accountId,
      categoryId: stored.categoryId,
      bookId: stored.bookId,
      equivalentAmount: 900,
      equivalentCurrency: EUR,
      createdAt: now,
      updatedAt: now,
    });
  });

  it("gives a copy of an archived Book's Entry the Account's default, else the viewed Book, else Home", () => {
    const old = bookOf(stored.bookId, { isArchived: true });
    const shop = bookOf('shop');
    const side = bookOf('side');
    const bookAfter = (
      books: Book[],
      viewedBook: Book | undefined,
      defaultBookId: BookId | null,
    ) => {
      const result = duplicateEntry(stored, {
        newId,
        today: day('2026-12-12'),
        now,
        accounts: [account({ defaultBookId })],
        books,
        viewedBook,
      });
      if (!result.ok) throw new Error('expected ok');
      return result.value.bookId;
    };
    expect(bookAfter([old, shop, side], side, shop.id)).toBe(shop.id);
    expect(bookAfter([old, shop, side], side, null)).toBe(side.id);
    expect(bookAfter([old, shop, side], undefined, null)).toBe(HOME_BOOK_ID);
    expect(bookAfter([bookOf(stored.bookId), shop], side, shop.id)).toBe(stored.bookId);
  });

  describe('a Series occurrence', () => {
    const ctx = {
      newId,
      today: day('2026-12-12'),
      now,
      accounts: [account()],
      books: [],
      viewedBook: undefined,
    };
    const series = {
      scheduleKind: 'repeating' as const,
      repeatEvery: 2,
      repeatUnit: 'weekly' as const,
      repeatEndOn: day('2027-06-30'),
      seriesId: 'rent1',
      seriesOn: day('2026-11-01'),
      nextOccurrenceCreated: true,
    };
    const copyOf = (source: Parameters<typeof duplicateEntry>[0]) => {
      const result = duplicateEntry(source, ctx);
      if (!result.ok) throw new Error('expected ok');
      return result.value;
    };

    it('copies a paid or skipped occurrence as a plain Entry (story 56)', () => {
      for (const status of ['posted', 'skipped'] as const) {
        const copy = copyOf(standardEntry({ ...series, status, dueOn: day('2026-12-20') }));
        expect(copy).toMatchObject({
          status: 'posted',
          scheduleKind: null,
          repeatEvery: null,
          repeatUnit: null,
          repeatEndOn: null,
          seriesId: null,
          seriesOn: null,
          dueOn: null,
          occurredOn: day('2026-12-12'),
        });
      }
    });

    it('keeps a waiting Entry kind and repeat, dated on its later Due date, as a new Series', () => {
      const copy = copyOf(
        standardEntry({ ...series, status: 'scheduled', dueOn: day('2026-12-20') }),
      );
      expect(copy).toMatchObject({
        status: 'posted',
        scheduleKind: 'repeating',
        repeatEvery: 2,
        repeatUnit: 'weekly',
        repeatEndOn: day('2027-06-30'),
        occurredOn: day('2026-12-20'),
        dueOn: null,
        seriesId: null,
        seriesOn: null,
        seriesDay: null,
        nextOccurrenceCreated: false,
      });
    });

    it('dates the copy of an overdue or due-today waiting Entry tomorrow', () => {
      for (const dueOn of ['2026-12-12', '2026-11-30']) {
        const source = standardEntry({ ...series, status: 'scheduled', dueOn: day(dueOn) });
        expect(copyOf(source).occurredOn).toBe(day('2026-12-13'));
      }
    });
  });

  it('is refused for a Balance Correction, a Transfer and an Entry on a Closed Account', () => {
    const ctx = {
      newId,
      today: day('2026-12-12'),
      now,
      accounts: [account()],
      books: [],
      viewedBook: undefined,
    };
    expect(duplicateEntry(standardEntry({ kind: 'balance-correction' }), ctx)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
    expect(duplicateEntry(standardEntry({ kind: 'transfer' }), ctx).ok).toBe(false);
    expect(duplicateEntry(stored, { ...ctx, accounts: [account({ isClosed: true })] }).ok).toBe(
      false,
    );
  });
});

describe('copyTargets', () => {
  const entry = standardEntry();
  it('lists open Accounts in the same currency other than its own', () => {
    const own = account();
    const other = account({ id: accountId('acc2') });
    const closed = account({ id: accountId('acc3'), isClosed: true });
    const euro = account({ id: accountId('acc4'), currency: EUR });
    expect(copyTargets(entry, [own, other, closed, euro])).toEqual([other]);
  });
});

describe('openAccountsIn', () => {
  it('lists open Accounts in the currency, leaving out the excepted one', () => {
    const own = account();
    const other = account({ id: accountId('acc2') });
    const closed = account({ id: accountId('acc3'), isClosed: true });
    const euro = account({ id: accountId('acc4'), currency: EUR });
    const all = [own, other, closed, euro];
    expect(openAccountsIn(own.currency, all, own.id)).toEqual([other]);
    expect(openAccountsIn(own.currency, all, null)).toEqual([own, other]);
  });
});

describe('defaultCopyTarget', () => {
  it('is the Default Account when it is a target, else null', () => {
    const plain = account({ id: accountId('acc2') });
    const main = account({ id: accountId('acc5'), isDefault: true });
    expect(defaultCopyTarget([plain, main])).toBe(main.id);
    expect(defaultCopyTarget([plain])).toBeNull();
  });
});

describe('copyToAccount', () => {
  const entry = standardEntry({ occurredOn: day('2026-01-02'), timeOfDay: 60 });
  const target = account({ id: accountId('acc2'), defaultBookId: 'biz' as BookId });
  const ctx = { newId, books: [bookOf('biz')], viewedBook: undefined, now };

  it('writes a new Entry on the target keeping date, time and amount', () => {
    const result = copyToAccount(entry, target, ctx);
    if (!result.ok) throw new Error('expected ok');
    expect(result.value).toMatchObject({
      id: newId,
      accountId: target.id,
      amount: entry.amount,
      occurredOn: day('2026-01-02'),
      timeOfDay: 60,
      bookId: 'biz',
      createdAt: now,
    });
  });

  it('takes the viewed Book when the target has none, else Home', () => {
    const plain = account({ id: accountId('acc2') });
    const viewed = bookOf('viewed');
    const withViewed = copyToAccount(entry, plain, { ...ctx, viewedBook: viewed });
    expect(withViewed.ok && withViewed.value.bookId).toBe('viewed');
    const home = copyToAccount(entry, plain, ctx);
    expect(home.ok && home.value.bookId).toBe(HOME_BOOK_ID);
  });

  it.each(['skipped', 'scheduled'] as const)('refuses a %s Entry on a Closed Account', (status) => {
    expect(copyToAccount({ ...entry, status }, target, ctx)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
  });

  describe('the Book the dialog names and the Book the copy gets', () => {
    const home = bookOf(HOME_BOOK_ID, { name: 'Home', kind: 'personal' });
    const shop = bookOf('shop', { name: 'Shop' });
    const side = bookOf('side', { name: 'Side job' });
    const old = bookOf('old', { name: 'Old shop', isArchived: true });
    const books = [home, shop, side, old];
    const gone = 'gone' as BookId;

    it.each([
      { why: 'the default Book', defaultBookId: shop.id, viewedBook: side, name: 'Shop' },
      { why: 'archived default', defaultBookId: old.id, viewedBook: side, name: 'Side job' },
      { why: 'missing default', defaultBookId: gone, viewedBook: side, name: 'Side job' },
      { why: 'no default', defaultBookId: null, viewedBook: side, name: 'Side job' },
      { why: 'archived viewed Book', defaultBookId: null, viewedBook: old, name: 'Home' },
      { why: 'both archived', defaultBookId: old.id, viewedBook: old, name: 'Home' },
      { why: 'all Books viewed', defaultBookId: null, viewedBook: undefined, name: 'Home' },
    ])('are the same: $why gives $name', ({ defaultBookId, viewedBook, name }) => {
      const to = account({ id: accountId('acc2'), defaultBookId });
      const copy = copyToAccount(entry, to, { ...ctx, books, viewedBook });
      if (!copy.ok) throw new Error('expected ok');
      expect(copy.value.bookId).toBe(bookOfCopy(to, { books, viewedBook }));
      expect(books.find((book) => book.id === copy.value.bookId)?.name).toBe(name);
      expect(copyBookName(to, { books, viewedBook })).toBe(name);
    });

    it('is not named without an active Business Book', () => {
      expect(copyBookName(target, { books: [home, old], viewedBook: undefined })).toBeNull();
    });
  });

  it('is refused for a Transfer, a Balance Correction and a target that is not allowed', () => {
    expect(copyToAccount(standardEntry({ kind: 'transfer' }), target, ctx).ok).toBe(false);
    expect(copyToAccount(standardEntry({ kind: 'balance-correction' }), target, ctx).ok).toBe(
      false,
    );
    expect(copyToAccount(entry, account({ id: accountId('acc2'), isClosed: true }), ctx).ok).toBe(
      false,
    );
    expect(copyToAccount(entry, account({ id: accountId('acc2'), currency: EUR }), ctx).ok).toBe(
      false,
    );
    expect(copyToAccount(entry, account(), ctx).ok).toBe(false);
  });
});
