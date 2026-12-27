import { describe, expect, it } from 'vitest';
import { mainCategoryChoices, subcategoryChoices } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

describe('mainCategoryChoices', () => {
  const b = category('b', { sortOrder: 2 });
  const a = category('a', { sortOrder: 1 });
  const income = category('inc', { kind: 'income', sortOrder: 0 });
  const sub = category('sub', { parentId: a.id });
  const old = category('old', { isArchived: true, sortOrder: 3 });
  const all = [b, a, income, sub, old];

  it('lists the mains of one Kind in list order', () => {
    expect(mainCategoryChoices(all, 'expense', null)).toEqual([a, b]);
    expect(mainCategoryChoices(all, 'income', null)).toEqual([income]);
  });
  it('keeps an archived main only while it is the chosen one', () => {
    expect(mainCategoryChoices(all, 'expense', old.id)).toEqual([a, b, old]);
  });
});

describe('subcategoryChoices', () => {
  const parent = category('p');
  const second = category('s2', { parentId: parent.id, sortOrder: 2 });
  const first = category('s1', { parentId: parent.id, sortOrder: 1 });
  const old = category('old', { parentId: parent.id, isArchived: true, sortOrder: 3 });
  const other = category('o', { parentId: category('q').id });
  const all = [parent, second, first, old, other];

  it('lists the subcategories of a parent in list order', () => {
    expect(subcategoryChoices(all, parent.id, null)).toEqual([first, second]);
  });
  it('keeps an archived one only while chosen', () => {
    expect(subcategoryChoices(all, parent.id, old.id)).toEqual([first, second, old]);
  });
  it('is empty without a parent', () => {
    expect(subcategoryChoices(all, null, null)).toEqual([]);
  });
});
