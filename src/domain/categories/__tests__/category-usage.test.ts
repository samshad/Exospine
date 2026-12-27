import { describe, expect, it } from 'vitest';
import { CATEGORY_USAGE_LABELS, categoryCantDeleteMessage } from '../..';

describe('category usage', () => {
  it('lists subcategories, entries, then deleted items', () => {
    expect(CATEGORY_USAGE_LABELS.map((l) => l.check)).toEqual([
      'subcategories',
      'entries',
      'budgets',
      'loans',
      'deletedItems',
    ]);
  });
  it('words each label in singular and plural', () => {
    expect(categoryCantDeleteMessage({}, 1)).toBe('1 subcategory uses it.');
    expect(categoryCantDeleteMessage({ entries: 1 }, 0)).toBe('1 entry uses it.');
    expect(categoryCantDeleteMessage({ deletedItems: 1 }, 0)).toBe(
      '1 deleted item in Recently Deleted uses it.',
    );
    expect(categoryCantDeleteMessage({ deletedItems: 4 }, 0)).toBe(
      '4 deleted items in Recently Deleted use it.',
    );
  });
  it('words a budget use between entries and deleted items', () => {
    expect(categoryCantDeleteMessage({ entries: 12, budgets: 1, deletedItems: 2 }, 2)).toBe(
      '2 subcategories, 12 entries, 1 budget and 2 deleted items in Recently Deleted use it.',
    );
  });
  it('words a loan use between budgets and deleted items', () => {
    expect(categoryCantDeleteMessage({ loans: 1 }, 0)).toBe('1 loan uses it.');
    expect(
      categoryCantDeleteMessage({ entries: 2, budgets: 1, loans: 2, deletedItems: 1 }, 0),
    ).toBe('2 entries, 1 budget, 2 loans and 1 deleted item in Recently Deleted use it.');
  });
  it('puts subcategories first', () => {
    expect(categoryCantDeleteMessage({ entries: 12, deletedItems: 2 }, 2)).toBe(
      '2 subcategories, 12 entries and 2 deleted items in Recently Deleted use it.',
    );
  });
  it('gives an empty text when nothing uses it', () => {
    expect(categoryCantDeleteMessage({ entries: 0, deletedItems: 0 }, 0)).toBe('');
  });
});
