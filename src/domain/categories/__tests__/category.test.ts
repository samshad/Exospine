import { describe, expect, it } from 'vitest';
import {
  parseCategoryId,
  selectableCategories,
  STARTER_CATEGORIES,
  subcategoriesOf,
  validateCategory,
} from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

describe('parseCategoryId', () => {
  it.each(['cat-1', 'A_b-9', 'x'.repeat(64)])('accepts %s', (text) => {
    expect(parseCategoryId(text)).toEqual({ ok: true, value: text });
  });
  it.each(['', 'a b', 'é', 'x'.repeat(65), 'a/b'])('rejects %j', (text) => {
    expect(parseCategoryId(text)).toEqual({ ok: false, error: 'invalid-id' });
  });
});

describe('subcategoriesOf', () => {
  it('lists the Subcategories of one main Category, archived ones too', () => {
    const main = category('m');
    const live = category('a', { parentId: main.id });
    const archived = category('b', { parentId: main.id, isArchived: true });
    const other = category('c', { parentId: category('x').id });
    expect(subcategoriesOf(main.id, [main, live, archived, other])).toEqual([live, archived]);
  });
});

describe('STARTER_CATEGORIES', () => {
  it('lists the twelve Starter Categories in order', () => {
    expect(STARTER_CATEGORIES.map((c) => [c.id, c.name, c.kind, c.sortOrder])).toEqual([
      ['cat-groceries', 'Groceries', 'expense', 0],
      ['cat-dining-out', 'Dining Out', 'expense', 1],
      ['cat-transport', 'Transport', 'expense', 2],
      ['cat-housing', 'Housing', 'expense', 3],
      ['cat-utilities', 'Utilities', 'expense', 4],
      ['cat-health', 'Health', 'expense', 5],
      ['cat-shopping', 'Shopping', 'expense', 6],
      ['cat-entertainment', 'Entertainment', 'expense', 7],
      ['cat-other-expense', 'Other Expense', 'expense', 8],
      ['cat-salary', 'Salary', 'income', 0],
      ['cat-business-income', 'Business Income', 'income', 1],
      ['cat-other-income', 'Other Income', 'income', 2],
    ]);
  });
  it('uses valid ids', () => {
    for (const c of STARTER_CATEGORIES) expect(parseCategoryId(c.id).ok).toBe(true);
  });
});

describe('validateCategory', () => {
  const main = category('main');
  const incomeMain = category('inc', { kind: 'income' });
  const check = (c: ReturnType<typeof category>, all = [main, incomeMain]) =>
    validateCategory(c, all);

  it('accepts a main Category and a matching Subcategory', () => {
    expect(check(category('m2')).ok).toBe(true);
    expect(check(category('sub', { parentId: main.id })).ok).toBe(true);
  });
  it('requires a name', () => {
    expect(check(category('n', { name: '  ' }))).toEqual({ ok: false, error: 'name-required' });
  });
  it('limits icon and emoji to 64', () => {
    expect(check(category('n', { icon: 'x'.repeat(65) }))).toEqual({
      ok: false,
      error: 'icon-too-long',
    });
    expect(check(category('n', { emoji: 'x'.repeat(65) }))).toEqual({
      ok: false,
      error: 'emoji-too-long',
    });
    expect(check(category('n', { icon: 'x'.repeat(64), emoji: 'x'.repeat(64) })).ok).toBe(true);
  });
  it('refuses its own parent', () => {
    const c = category('s', { parentId: category('s').id });
    expect(check(c)).toEqual({ ok: false, error: 'self-parent' });
  });
  it('refuses a missing parent', () => {
    expect(check(category('s', { parentId: category('zz').id }))).toEqual({
      ok: false,
      error: 'parent-missing',
    });
  });
  it('refuses a parent that is itself a Subcategory', () => {
    const sub = category('sub', { parentId: main.id });
    expect(check(category('deep', { parentId: sub.id }), [main, sub])).toEqual({
      ok: false,
      error: 'parent-not-main',
    });
  });
  it('refuses a Kind that differs from the parent', () => {
    expect(check(category('s', { parentId: main.id, kind: 'income' }))).toEqual({
      ok: false,
      error: 'kind-differs-from-parent',
    });
  });
  it('refuses a Category with Subcategories becoming a Subcategory', () => {
    const child = category('child', { parentId: main.id });
    const moving = category(main.id, { parentId: incomeMain.id, kind: 'income' });
    expect(check(moving, [main, incomeMain, child])).toEqual({
      ok: false,
      error: 'has-subcategories',
    });
  });
});

describe('selectableCategories', () => {
  const open = category('open');
  const archived = category('old', { isArchived: true });
  it('hides archived Categories', () => {
    expect(selectableCategories([open, archived], null)).toEqual([open]);
  });
  it('keeps an archived Category that is already chosen', () => {
    expect(selectableCategories([open, archived], archived.id)).toEqual([open, archived]);
  });
});
