import { describe, expect, it } from 'vitest';
import { checkCategoryDelete } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const food = category('food');
const coffee = category('coffee', { parentId: food.id });
const lone = category('lone');
const all = [food, coffee, lone];

describe('checkCategoryDelete', () => {
  it('refuses a Category with Subcategories first', () => {
    expect(checkCategoryDelete(food, all, { entries: 3 })).toEqual({
      ok: false,
      error: 'has-subcategories',
    });
  });
  it('refuses a Category in use', () => {
    expect(checkCategoryDelete(lone, all, { entries: 1 })).toEqual({ ok: false, error: 'in-use' });
  });
  it('refuses a Category a Recently Deleted item uses', () => {
    expect(checkCategoryDelete(lone, all, { entries: 0, deletedItems: 2 })).toEqual({
      ok: false,
      error: 'in-use',
    });
  });
  it('refuses a Category a live Budget uses', () => {
    expect(checkCategoryDelete(lone, all, { budgets: 1 })).toEqual({ ok: false, error: 'in-use' });
    expect(checkCategoryDelete(lone, all, { loans: 1 })).toEqual({ ok: false, error: 'in-use' });
  });
  it('allows a free one', () => {
    expect(checkCategoryDelete(lone, all, {})).toEqual({ ok: true, value: true });
    expect(checkCategoryDelete(coffee, all, { entries: 0, deletedItems: 0 })).toEqual({
      ok: true,
      value: true,
    });
  });
});
