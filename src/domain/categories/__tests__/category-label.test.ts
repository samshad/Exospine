import { describe, expect, it } from 'vitest';
import { categoryPathLabel } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const food = category('food', { name: 'Food' });
const coffee = category('coffee', { name: 'Coffee', parentId: food.id });
const all = [food, coffee];

describe('categoryPathLabel', () => {
  it('joins main and Subcategory', () => {
    expect(categoryPathLabel(food.id, coffee.id, all)).toBe('Food › Coffee');
  });
  it('shows a main alone', () => {
    expect(categoryPathLabel(food.id, null, all)).toBe('Food');
  });
  it('joins with another separator', () => {
    expect(categoryPathLabel(food.id, coffee.id, all, ' → ')).toBe('Food → Coffee');
  });

  it('is null for an unknown Category', () => {
    expect(categoryPathLabel(null, null, all)).toBeNull();
    expect(categoryPathLabel(coffee.id, null, [food])).toBeNull();
  });
});
