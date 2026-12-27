import { describe, expect, it } from 'vitest';
import { planCategoryArchive, planCategoryUnarchive } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const food = category('food');
const coffee = category('coffee', { parentId: food.id });
const tea = category('tea', { parentId: food.id, isArchived: true });
const snacks = category('snacks', { parentId: food.id });
const all = [food, coffee, tea, snacks];

describe('planCategoryArchive', () => {
  it('lists only the Subcategories it newly archives', () => {
    expect(planCategoryArchive(food, all)).toEqual({
      categoryId: food.id,
      subcategoryIds: [coffee.id, snacks.id],
    });
  });
  it('has no Subcategories for a Subcategory', () => {
    expect(planCategoryArchive(coffee, all)).toEqual({ categoryId: coffee.id, subcategoryIds: [] });
  });
});

describe('planCategoryUnarchive', () => {
  it('brings back a main and all its archived Subcategories', () => {
    const archivedMain = { ...food, isArchived: true };
    const subs = [coffee, tea, { ...snacks, isArchived: true }];
    expect(planCategoryUnarchive(archivedMain, [archivedMain, ...subs])).toEqual([
      food.id,
      tea.id,
      snacks.id,
    ]);
  });
  it('brings back a Subcategory with its archived parent', () => {
    const archivedMain = { ...food, isArchived: true };
    expect(planCategoryUnarchive(tea, [archivedMain, tea])).toEqual([tea.id, food.id]);
  });
  it('brings back only a Subcategory whose parent is open', () => {
    expect(planCategoryUnarchive(tea, all)).toEqual([tea.id]);
  });
});
