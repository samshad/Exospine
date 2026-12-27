import { describe, expect, it } from 'vitest';
import { findCategoryNameClash } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const food = category('food', { name: 'Food' });
const pay = category('pay', { name: 'Pay', kind: 'income' });
const old = category('old', { name: 'Old', isArchived: true });
const coffee = category('coffee', { name: 'Coffee', parentId: food.id });
const all = [food, pay, old, coffee];
const draft = (
  name: string,
  parentId = null as typeof food.id | null,
  id = null as typeof food.id | null,
) => ({
  id,
  name,
  parentId,
});

describe('findCategoryNameClash', () => {
  it('clashes main names across Kinds, ignoring case and spaces', () => {
    expect(findCategoryNameClash(draft('  pay '), all)).toBe(pay);
    expect(findCategoryNameClash(draft('FOOD'), all)).toBe(food);
  });
  it('counts archived Categories', () => {
    expect(findCategoryNameClash(draft('old'), all)).toBe(old);
  });
  it('clashes a Subcategory only under the same parent', () => {
    expect(findCategoryNameClash(draft('coffee', food.id), all)).toBe(coffee);
    expect(findCategoryNameClash(draft('coffee', pay.id), all)).toBeNull();
    expect(findCategoryNameClash(draft('coffee'), all)).toBeNull();
    expect(findCategoryNameClash(draft('Food', food.id), all)).toBeNull();
  });
  it('ignores the Category being edited', () => {
    expect(findCategoryNameClash(draft('Food', null, food.id), all)).toBeNull();
    expect(findCategoryNameClash(draft('Pay', null, food.id), all)).toBe(pay);
  });
});
