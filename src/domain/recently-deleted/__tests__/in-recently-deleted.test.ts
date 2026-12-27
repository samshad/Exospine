import { describe, expect, it } from 'vitest';

import { inRecentlyDeleted, type RecentlyDeletedItem } from '../..';
import { entryItem } from './fixtures';

const item = (over: Partial<RecentlyDeletedItem>): RecentlyDeletedItem => ({
  ...entryItem(),
  ...over,
});

describe('inRecentlyDeleted', () => {
  it('finds an item by its type and id only', () => {
    const bin = [item({ itemType: 'account', itemId: 'cash' })];
    expect(inRecentlyDeleted(bin, 'account', 'cash')).toBe(true);
    expect(inRecentlyDeleted(bin, 'book', 'cash')).toBe(false);
    expect(inRecentlyDeleted(bin, 'account', 'bank')).toBe(false);
    expect(inRecentlyDeleted([], 'account', 'cash')).toBe(false);
  });

  it('finds a Subcategory deleted with its main inside the Category item', () => {
    const bin = [item({ itemType: 'category', itemId: 'food', categoryIds: ['food', 'lunch'] })];
    expect(inRecentlyDeleted(bin, 'category', 'food')).toBe(true);
    expect(inRecentlyDeleted(bin, 'category', 'lunch')).toBe(true);
    expect(inRecentlyDeleted(bin, 'category', 'rent')).toBe(false);
  });

  it('never reads another type’s ids: an Account item’s Book is not a deleted Book', () => {
    const bin = [item({ itemType: 'account', itemId: 'cash', bookIds: ['studio'] })];
    expect(inRecentlyDeleted(bin, 'book', 'studio')).toBe(false);
    const entry = [item({ itemType: 'entry', itemId: 'e1', categoryIds: ['food'] })];
    expect(inRecentlyDeleted(entry, 'category', 'food')).toBe(false);
  });
});
