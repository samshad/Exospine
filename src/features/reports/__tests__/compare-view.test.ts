import { testBook } from '@/db/testing';
import {
  type BookId,
  type CompareBlock,
  type CompareSides,
  type CurrencyCode,
  type RecentlyDeletedItem,
  TOO_LARGE,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  compareBookOptions,
  compareBookSide,
  compareNotes,
  compareRows,
  compareTooLarge,
} from '../model/compare-view';

const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop', sortOrder: 1 });
const OLD = testBook({ id: 'old' as BookId, name: 'Old', sortOrder: 2, isArchived: true });
const sides = (bookA: string, bookB: string): CompareSides =>
  ({ bookA, bookB, periodA: { kind: 'all' }, periodB: { kind: 'all' } }) as unknown as CompareSides;

describe('compare view model', () => {
  it('offers Books without "All books" and puts archived ones in a group', () => {
    const options = compareBookOptions([SHOP, OLD]);
    expect(options.map((o) => o.label)).not.toContain('All books');
    expect(options.find((o) => o.label === 'Old')?.group).toBe('Archived');
  });

  it('adds a "Deleted book" row for a stored Book that is gone', () => {
    const side = compareBookSide('gone' as never, [SHOP]);
    expect(side.label).toBe('Deleted book');
    expect(side.options.map((o) => o.label)).toContain('Deleted book');
  });

  it('notes the same Books only for equal book sides', () => {
    expect(compareNotes('periods', sides('home', 'home'), [SHOP])).toHaveLength(1);
    expect(compareNotes('books', sides('home', 'home'), [SHOP])).toHaveLength(2);
    expect(compareNotes('books', sides('home', 'business'), [SHOP])).toHaveLength(1);
  });

  it('says which side has a deleted Book, and offers a restore only from Recently Deleted', () => {
    const bin = [{ itemType: 'book', itemId: 'binned' }] as unknown as RecentlyDeletedItem[];
    const notes = (a: string, b: string, read?: RecentlyDeletedItem[]) =>
      compareNotes('books', sides(a, b), [SHOP, OLD], read).slice(1);
    const restoreA =
      'The book on side A was deleted, so side A has no entries. Restore it from Recently Deleted, or choose another book.';
    const goneB = 'The book on side B was deleted, so side B has no entries. Choose another book.';
    expect(notes('binned', 'home', bin)).toEqual([restoreA]);
    expect(notes('business', 'gone', bin)).toEqual([goneB]);
    expect(notes('binned', 'gone', bin)).toEqual([restoreA, goneB]);
    // An archived Book still has its entries.
    expect(notes('shop', 'old', bin)).toEqual([]);
    // Until Recently Deleted is read, no line guesses.
    expect(notes('binned', 'gone')).toEqual([]);
    expect(compareNotes('periods', sides('binned', 'gone'), [SHOP], bin)).toHaveLength(1);
  });

  it('reports a too-large figure and builds signed rows', () => {
    const line = (a: unknown, b: unknown, difference: unknown) =>
      ({ line: 'expense', a, b, difference }) as never;
    const block = (lines: never[]): CompareBlock => ({ currency: 'CAD' as CurrencyCode, lines });
    const small = block([line(5, 2, 3)]);
    expect(compareTooLarge([small])).toBe(false);
    expect(compareTooLarge([block([line(TOO_LARGE, 1, TOO_LARGE)])])).toBe(true);
    const [row] = compareRows(
      small,
      { a: 'X', b: 'Y' },
      (amount, _c, signed) => `${signed ? '+' : ''}${String(amount)}`,
    );
    expect(row?.figures.map((f) => f.value)).toEqual(['5', '2', '+3']);
    // The title is found by the line's name, not its place in the block.
    expect(row?.label).toBe('Expense');
    expect(row?.figures.map((f) => f.term)).toEqual(['A: X', 'B: Y', 'Difference']);
  });
});
