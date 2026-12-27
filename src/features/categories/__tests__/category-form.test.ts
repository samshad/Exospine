import { testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildCategory, formFromCategory, formNote, initialNewForm } from '../model/category-form';
import { CATEGORY_ICONS, suggestionFor } from '@/components/domain/icon-choices';

const id = (text: string) => text as CategoryId;
const food = testCategory({ id: id('food'), name: 'Food' });
const income = testCategory({ id: id('pay'), name: 'Pay', kind: 'income' });
const coffee = testCategory({ id: id('coffee'), name: 'Coffee', parentId: id('food') });
const all = [food, income, coffee];

describe('category form', () => {
  it('names what blocks Save', () => {
    expect(formNote(initialNewForm(null))).toBe('Enter a category name');
    const sub = { ...initialNewForm(null), name: 'x', level: 'sub' as const };
    expect(formNote(sub)).toBe('Choose a parent category');
    expect(formNote({ ...sub, parentId: 'food' })).toBeNull();
  });

  it('takes the parent Kind for a Subcategory', () => {
    const form = { ...initialNewForm(income), name: ' Bonus ' };
    const built = buildCategory(form, { categories: all, stored: null, newId: 'new-1' });
    expect(built.ok && built.category).toMatchObject({
      name: 'Bonus',
      kind: 'income',
      parentId: 'pay',
    });
  });

  it('reports clashes with the fixed texts', () => {
    const main = { ...initialNewForm(null), name: 'income ', kind: 'income' as const };
    const clash = { ...initialNewForm(null), name: 'PAY' };
    expect(buildCategory(main, { categories: all, stored: null, newId: 'n' }).ok).toBe(true);
    expect(buildCategory(clash, { categories: all, stored: null, newId: 'n' })).toEqual({
      ok: false,
      nameError: 'A category called "PAY" already exists.',
    });
    const sub = { ...initialNewForm(food), name: 'coffee' };
    expect(buildCategory(sub, { categories: all, stored: null, newId: 'n' })).toEqual({
      ok: false,
      nameError: 'Food already has a subcategory called "coffee"',
    });
  });

  it('lets a saved Category keep its own name', () => {
    const built = buildCategory(formFromCategory(food), {
      categories: all,
      stored: food,
      newId: 'n',
    });
    expect(built.ok && built.category.id).toBe('food');
  });

  it('gives every icon a unique name and a suggestion', () => {
    expect(new Set(CATEGORY_ICONS.map((icon) => icon.name)).size).toBe(CATEGORY_ICONS.length);
    expect(suggestionFor('ShoppingCart')).toBe('Groceries');
    expect(suggestionFor('Nope')).toBeNull();
  });
});
