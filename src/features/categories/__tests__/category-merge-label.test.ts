import { describe, expect, it } from 'vitest';

import type { Category, CategoryId } from '@/domain';

import { mergeCategoryLabel } from '../model/category-merge';

const cat = (id: string, over: Partial<Category> = {}): Category => ({
  id: id as CategoryId,
  name: id,
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
  ...over,
});

describe('mergeCategoryLabel', () => {
  const food = cat('Food');
  const coffee = cat('Coffee', { parentId: food.id });

  it('reads a main Category by its name and a Subcategory as Parent → Sub', () => {
    expect(mergeCategoryLabel(food, [food, coffee])).toBe('Food');
    expect(mergeCategoryLabel(coffee, [food, coffee])).toBe('Food → Coffee');
  });

  it('keeps Parent → Sub when the Subcategory is not in the list', () => {
    expect(mergeCategoryLabel(coffee, [food])).toBe('Food → Coffee');
  });

  it('falls back to the Subcategory name when its parent is missing', () => {
    expect(mergeCategoryLabel(coffee, [coffee])).toBe('Coffee');
  });
});
