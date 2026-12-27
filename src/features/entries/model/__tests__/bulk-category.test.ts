import { testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { isLivePick } from '../bulk-category';

const id = (value: string) => value as CategoryId;
const categories = [
  testCategory({ id: id('food'), name: 'Food' }),
  testCategory({ id: id('old'), name: 'Old', isArchived: true }),
  testCategory({ id: id('pay'), name: 'Pay', kind: 'income' }),
  testCategory({ id: id('snacks'), name: 'Snacks', parentId: id('food') }),
  testCategory({ id: id('gone'), name: 'Gone', parentId: id('food'), isArchived: true }),
  testCategory({ id: id('bonus'), name: 'Bonus', kind: 'income', parentId: id('pay') }),
];
const pick = (
  categoryId: string,
  subcategoryId: string | null = null,
  kind = 'expense' as const,
) => ({
  categoryId: id(categoryId),
  subcategoryId: subcategoryId === null ? null : id(subcategoryId),
  kind,
});

describe('isLivePick (write-time Category check)', () => {
  it('accepts an unarchived main Category of the Kind, with or without its Subcategory', () => {
    expect(isLivePick(categories, pick('food'))).toBe(true);
    expect(isLivePick(categories, pick('food', 'snacks'))).toBe(true);
  });

  it('refuses a missing, archived, child or other-Kind Category', () => {
    expect(isLivePick(categories, pick('nope'))).toBe(false);
    expect(isLivePick(categories, pick('old'))).toBe(false);
    expect(isLivePick(categories, pick('snacks'))).toBe(false);
    expect(isLivePick(categories, pick('pay'))).toBe(false);
  });

  it('refuses an archived Subcategory or one of another Category', () => {
    expect(isLivePick(categories, pick('food', 'gone'))).toBe(false);
    expect(isLivePick(categories, pick('food', 'bonus'))).toBe(false);
  });
});
