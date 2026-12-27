import { testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildCategoryList } from '../model/category-list';

const id = (text: string) => text as CategoryId;

describe('buildCategoryList', () => {
  it('splits by Kind, orders mains and puts active children under their main', () => {
    const list = buildCategoryList([
      testCategory({ id: id('b'), name: 'Bills', sortOrder: 1 }),
      testCategory({ id: id('a'), name: 'Food', sortOrder: 0 }),
      testCategory({ id: id('a2'), name: 'Snacks', parentId: id('a'), sortOrder: 1 }),
      testCategory({ id: id('a1'), name: 'Coffee', parentId: id('a'), sortOrder: 0 }),
      testCategory({ id: id('s'), name: 'Pay', kind: 'income' }),
    ]);
    expect(list.expense.map((g) => g.category.name)).toEqual(['Food', 'Bills']);
    expect(list.expense[0]?.children.map((c) => c.name)).toEqual(['Coffee', 'Snacks']);
    expect(list.income.map((g) => g.category.name)).toEqual(['Pay']);
    expect(list.archived).toEqual([]);
  });

  it('lists every archived Category, a Subcategory as its path, and keeps them out of the sections', () => {
    const list = buildCategoryList([
      testCategory({ id: id('a'), name: 'Food' }),
      testCategory({ id: id('a1'), name: 'Coffee', parentId: id('a'), isArchived: true }),
      testCategory({ id: id('o'), name: 'Old', isArchived: true }),
      testCategory({ id: id('i'), name: 'Gift', kind: 'income', isArchived: true }),
    ]);
    expect(list.archived.map((a) => a.label)).toEqual(['Food › Coffee', 'Old', 'Gift']);
    expect(list.expense[0]?.children).toEqual([]);
    expect(list.expense.map((g) => g.category.name)).toEqual(['Food']);
    expect(list.income).toEqual([]);
  });
});
