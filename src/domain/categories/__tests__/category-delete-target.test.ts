import { describe, expect, it } from 'vitest';
import {
  categoryDeleteTarget,
  categorySavedTitles,
  utcMillis,
  type CategoryId,
  type SavedTitle,
  type SavedTitleId,
} from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const food = category('food');
const coffee = category('coffee', { parentId: food.id });
const tea = category('tea', { parentId: food.id });
const fuel = category('fuel');
const all = [food, coffee, tea, fuel];

const title = (id: string, categoryId: string, subcategoryId: string | null): SavedTitle => ({
  id: id as SavedTitleId,
  pattern: id,
  matchMode: 'contains',
  categoryId: categoryId as CategoryId,
  subcategoryId: subcategoryId as CategoryId | null,
  sortOrder: 0,
  createdAt: utcMillis(1),
});
const onFood = title('t1', 'food', null);
const onCoffee = title('t2', 'food', 'coffee');
const onFuel = title('t3', 'fuel', null);
const titles = [onFood, onCoffee, onFuel];

describe('categoryDeleteTarget', () => {
  it('carries a main Category with its Subcategories and Saved Titles', () => {
    expect(categoryDeleteTarget(food, all, titles, [])).toEqual({
      type: 'category',
      category: food,
      subcategories: [coffee, tea],
      savedTitles: [onFood, onCoffee],
      limits: [],
    });
  });
  it('carries a Subcategory with only the Saved Titles that name it', () => {
    expect(categoryDeleteTarget(coffee, all, titles, [])).toEqual({
      type: 'category',
      category: coffee,
      subcategories: [],
      savedTitles: [onCoffee],
      limits: [],
    });
  });
  it('carries nothing extra for a Category with none', () => {
    expect(categoryDeleteTarget(tea, all, [], [])).toEqual({
      type: 'category',
      category: tea,
      subcategories: [],
      savedTitles: [],
      limits: [],
    });
  });
});

describe('categorySavedTitles', () => {
  it('gives a main the titles on it and a Subcategory those naming it', () => {
    expect(categorySavedTitles(food, titles)).toEqual([onFood, onCoffee]);
    expect(categorySavedTitles(coffee, titles)).toEqual([onCoffee]);
  });
});
