import { describe, expect, it } from 'vitest';
import { planLevelMove, rewritePair } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const food = category('food', { name: 'Food' });
const drinks = category('drinks', { name: 'Drinks' });
const pay = category('pay', { name: 'Pay', kind: 'income' });
const coffee = category('coffee', { name: 'Coffee', parentId: food.id });
const all = [food, drinks, pay, coffee];

const plan = (categoryId: string, parent: { id: string } | null, cats = all) => {
  const found = cats.find((c) => c.id === categoryId);
  return planLevelMove(
    {
      categoryId: (found?.id ?? categoryId) as typeof food.id,
      parentId: (parent?.id ?? null) as typeof food.id | null,
    },
    cats,
  );
};

describe('planLevelMove', () => {
  it('moves a Subcategory to a new parent', () => {
    const result = plan('coffee', drinks);
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.value.category).toMatchObject({ parentId: drinks.id, kind: 'expense' });
    expect(result.value.kindChange).toBeNull();
    expect(result.value.rewrite).toEqual({
      match: { column: 'subcategory', id: coffee.id },
      to: { categoryId: drinks.id, subcategoryId: coffee.id },
      fromCategoryId: food.id,
    });
  });
  it('carries the old main on the rewrite (null for a main)', () => {
    const toMain = plan('coffee', null);
    const toSub = plan('drinks', pay);
    if (!toMain.ok || !toSub.ok) throw new Error('refused');
    expect(toMain.value.rewrite.fromCategoryId).toBe(food.id);
    expect(toSub.value.rewrite.fromCategoryId).toBeNull();
  });
  it('makes a Subcategory a main Category', () => {
    const result = plan('coffee', null);
    if (!result.ok) throw new Error('refused');
    expect(result.value.category.parentId).toBeNull();
    expect(result.value.kindChange).toBeNull();
    expect(result.value.rewrite).toEqual({
      match: { column: 'subcategory', id: coffee.id },
      to: { categoryId: coffee.id, subcategoryId: null },
      fromCategoryId: food.id,
    });
  });
  it('makes a main Category a Subcategory and flags a Kind switch', () => {
    const result = plan('drinks', pay);
    if (!result.ok) throw new Error('refused');
    expect(result.value.category).toMatchObject({ parentId: pay.id, kind: 'income' });
    expect(result.value.kindChange).toBe('income');
    expect(result.value.rewrite).toEqual({
      match: { column: 'category', id: drinks.id },
      to: { categoryId: pay.id, subcategoryId: drinks.id },
      fromCategoryId: null,
    });
  });
  it('refuses in order', () => {
    const error = (r: ReturnType<typeof plan>) => (r.ok ? null : r.error);
    expect(error(plan('nope', null))).toBe('not-found');
    expect(error(plan('coffee', food))).toBe('no-change');
    expect(error(plan('food', null))).toBe('no-change');
    expect(error(plan('drinks', drinks))).toBe('self-parent');
    expect(error(plan('drinks', { id: 'ghost' }))).toBe('parent-missing');
    expect(error(plan('drinks', coffee))).toBe('parent-not-main');
    expect(error(plan('food', drinks))).toBe('has-subcategories');
  });
  it('refuses a duplicate name under the new parent or among mains', () => {
    const twin = category('twin', { name: ' coffee ', parentId: drinks.id });
    expect(plan('coffee', drinks, [...all, twin])).toEqual({ ok: false, error: 'name-taken' });
    const main = category('main', { name: 'COFFEE', isArchived: true });
    expect(plan('coffee', null, [...all, main])).toEqual({ ok: false, error: 'name-taken' });
  });
});

describe('rewritePair', () => {
  const sub = {
    match: { column: 'subcategory', id: coffee.id },
    to: { categoryId: drinks.id, subcategoryId: coffee.id },
  } as const;
  it('rewrites a matching pair', () => {
    expect(rewritePair({ categoryId: food.id, subcategoryId: coffee.id }, sub)).toEqual({
      categoryId: drinks.id,
      subcategoryId: coffee.id,
    });
  });
  it('returns null when the pair does not match', () => {
    expect(rewritePair({ categoryId: food.id, subcategoryId: null }, sub)).toBeNull();
    const main = {
      match: { column: 'category', id: drinks.id },
      to: { categoryId: pay.id, subcategoryId: drinks.id },
    } as const;
    expect(rewritePair({ categoryId: drinks.id, subcategoryId: null }, main)).toEqual({
      categoryId: pay.id,
      subcategoryId: drinks.id,
    });
    expect(rewritePair({ categoryId: null, subcategoryId: null }, main)).toBeNull();
  });
});
