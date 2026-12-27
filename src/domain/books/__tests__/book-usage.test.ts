import { describe, expect, it } from 'vitest';
import { BOOK_USAGE_LABELS, bookCantDeleteMessage } from '../..';

describe('book usage', () => {
  it('lists entries, budgets, loans, tax filings, then deleted items', () => {
    expect(BOOK_USAGE_LABELS.map((l) => l.check)).toEqual([
      'entries',
      'budgets',
      'loans',
      'taxFilings',
      'deletedItems',
    ]);
  });
  it('words a budget use in the 03 order', () => {
    expect(
      bookCantDeleteMessage({ entries: 2, budgets: 1, loans: 0, taxFilings: 0, deletedItems: 3 }),
    ).toBe('2 entries, 1 budget and 3 deleted items in Recently Deleted use it.');
  });
  it('words a loan use after budgets', () => {
    expect(
      bookCantDeleteMessage({ entries: 0, budgets: 0, loans: 1, taxFilings: 0, deletedItems: 0 }),
    ).toBe('1 loan uses it.');
    expect(
      bookCantDeleteMessage({ entries: 2, budgets: 1, loans: 2, taxFilings: 0, deletedItems: 0 }),
    ).toBe('2 entries, 1 budget and 2 loans use it.');
  });
  it('words a tax filing use between loans and deleted items', () => {
    const none = { entries: 0, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 0 };
    expect(bookCantDeleteMessage({ ...none, taxFilings: 2 })).toBe('2 tax filings use it.');
    expect(bookCantDeleteMessage({ ...none, taxFilings: 1 })).toBe('1 tax filing uses it.');
    expect(bookCantDeleteMessage({ ...none, loans: 1, taxFilings: 2, deletedItems: 3 })).toBe(
      '1 loan, 2 tax filings and 3 deleted items in Recently Deleted use it.',
    );
  });
  it('words the message in singular and plural', () => {
    expect(
      bookCantDeleteMessage({ entries: 12, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 0 }),
    ).toBe('12 entries use it.');
    expect(
      bookCantDeleteMessage({ entries: 0, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 1 }),
    ).toBe('1 deleted item in Recently Deleted uses it.');
    expect(
      bookCantDeleteMessage({ entries: 2, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 3 }),
    ).toBe('2 entries and 3 deleted items in Recently Deleted use it.');
    expect(
      bookCantDeleteMessage({ entries: 1, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 1 }),
    ).toBe('1 entry and 1 deleted item in Recently Deleted use it.');
    expect(
      bookCantDeleteMessage({ entries: 0, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 0 }),
    ).toBe('');
  });
});
