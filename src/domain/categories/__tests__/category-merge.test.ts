import { describe, expect, it } from 'vitest';
import {
  checkCategoryMerge,
  rewrittenPair,
  planCategoryMerge,
  utcMillis,
  type Category,
  type CategoryId,
  type SavedTitle,
  type SavedTitleId,
} from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';

const id = (text: string) => text as CategoryId;
const food = category('food', { name: 'Food' });
const groceries = category('groceries', { name: 'Groceries' });
const pay = category('pay', { name: 'Pay', kind: 'income' });
const coffee = category('coffee', { name: 'Coffee', parentId: food.id });
const fuel = category('fuel', { name: 'Fuel' });
const all = [food, groceries, pay, coffee, fuel];

const refusal = (source: Category, target: Category, rows = all) => {
  const result = checkCategoryMerge(source, target, rows);
  return result.ok ? null : result.error;
};

describe('checkCategoryMerge', () => {
  it('accepts two live mains of one Kind and returns the fresh pair', () => {
    const stale = { ...groceries, name: 'Old name' };
    const result = checkCategoryMerge(stale, food, all);
    expect(result).toEqual({ ok: true, value: { source: groceries, target: food } });
  });
  it('refuses in order: missing, same, under the source, Kind, level, archived', () => {
    expect(refusal(groceries, category('gone'))).toBe('missing');
    expect(refusal(category('gone'), food)).toBe('missing');
    expect(refusal(food, food)).toBe('same-category');
    expect(refusal(food, coffee)).toBe('target-under-source');
    expect(refusal(food, pay)).toBe('kind-differs');
    expect(refusal(coffee, groceries)).toBe('level-differs');
    expect(
      refusal(groceries, category('old', { isArchived: true }), [
        ...all,
        category('old', { isArchived: true }),
      ]),
    ).toBe('target-archived');
  });
  it('checks the order when several reasons apply', () => {
    const archivedIncome = category('old', { kind: 'income', isArchived: true, parentId: food.id });
    expect(refusal(food, archivedIncome, [...all, archivedIncome])).toBe('target-under-source');
    expect(refusal(groceries, archivedIncome, [...all, archivedIncome])).toBe('kind-differs');
  });
  it('allows an archived source', () => {
    const old = category('old', { isArchived: true });
    expect(refusal(old, food, [...all, old])).toBeNull();
  });
  it('reads fresh rows: a target archived since the dialog opened is refused', () => {
    const archived = { ...food, isArchived: true };
    expect(refusal(groceries, food, [archived, groceries])).toBe('target-archived');
    expect(refusal(groceries, food, [groceries])).toBe('missing');
  });
  it('lets a Subcategory merge into one under another parent', () => {
    const tea = category('tea', { parentId: fuel.id });
    expect(refusal(coffee, tea, [...all, tea])).toBeNull();
  });
});

const sub = (name: string, parent: Category, over: Partial<Category> = {}) =>
  category(`${parent.id}-${name.trim().toLowerCase()}`, { name, parentId: parent.id, ...over });

describe('planCategoryMerge, main merge', () => {
  it('joins same-named Subcategories (case and outer spaces ignored) and moves the rest in order', () => {
    const t0 = sub('Coffee', food, { sortOrder: 0 });
    const t1 = sub('Bread', food, { sortOrder: 4 });
    const s2 = sub('  COFFEE ', groceries, { sortOrder: 2 });
    const s1 = sub('Milk', groceries, { sortOrder: 1 });
    const s3 = sub('Eggs', groceries, { sortOrder: 3, isArchived: true });
    const plan = planCategoryMerge(groceries, food, [food, groceries, t0, t1, s1, s2, s3]);
    expect(plan.joins).toEqual([{ from: s2, into: t0 }]);
    expect(plan.moves).toEqual([
      { subcategory: s1, sortOrder: 5 },
      { subcategory: s3, sortOrder: 6 },
    ]);
    expect(plan.moves[1]?.subcategory.isArchived).toBe(true);
    expect(plan.removedIds).toEqual([s2.id, groceries.id]);
    expect(plan.remaps).toEqual([
      { column: 'category', from: groceries.id, to: food.id },
      { column: 'subcategory', from: s2.id, to: t0.id },
    ]);
    expect(plan).toMatchObject({ sourceMain: groceries, targetMain: food, pairRewrite: null });
  });
  it('unarchives an archived target match only when the joining source one was live', () => {
    const tArchived = sub('Coffee', food, { isArchived: true });
    const tArchived2 = sub('Tea', food, { isArchived: true });
    const sLive = sub('coffee', groceries);
    const sOld = sub('tea', groceries, { isArchived: true });
    const plan = planCategoryMerge(groceries, food, [
      food,
      groceries,
      tArchived,
      tArchived2,
      sLive,
      sOld,
    ]);
    expect(plan.unarchiveIds).toEqual([tArchived.id]);
  });
  it('starts moves at 0 when the target has no Subcategories', () => {
    const s = sub('Milk', groceries, { sortOrder: 7 });
    const plan = planCategoryMerge(groceries, food, [food, groceries, s]);
    expect(plan.moves).toEqual([{ subcategory: s, sortOrder: 0 }]);
  });
  it('merges a main with no Subcategories cleanly', () => {
    const plan = planCategoryMerge(groceries, food, all);
    expect(plan).toMatchObject({
      joins: [],
      moves: [],
      unarchiveIds: [],
      removedIds: [groceries.id],
    });
    expect(plan.remaps).toEqual([{ column: 'category', from: groceries.id, to: food.id }]);
  });
});

describe('planCategoryMerge, Subcategory merge', () => {
  it('rewrites the pair across parents and removes only the source', () => {
    const tea = category('tea', { name: 'Tea', parentId: fuel.id });
    const plan = planCategoryMerge(coffee, tea, [...all, tea]);
    expect(plan).toMatchObject({
      sourceMain: food,
      targetMain: fuel,
      joins: [],
      moves: [],
      unarchiveIds: [],
      removedIds: [coffee.id],
      remaps: [],
      pairRewrite: {
        match: { column: 'subcategory', id: coffee.id },
        to: { categoryId: fuel.id, subcategoryId: tea.id },
      },
    });
  });
});

describe('rewrittenPair', () => {
  const t0 = sub('Coffee', food);
  const s1 = sub('Milk', groceries);
  const s2 = sub('coffee', groceries);
  const mainPlan = planCategoryMerge(groceries, food, [food, groceries, t0, s1, s2]);
  const pair = (categoryId: string, subcategoryId: string | null) => ({
    categoryId: id(categoryId),
    subcategoryId: subcategoryId === null ? null : id(subcategoryId),
  });

  it('moves a main merge pair: main to target, joined sub to its match, moved sub kept', () => {
    expect(rewrittenPair(pair('groceries', null), mainPlan)).toEqual(pair('food', null));
    expect(rewrittenPair(pair('groceries', s2.id), mainPlan)).toEqual(pair('food', t0.id));
    expect(rewrittenPair(pair('groceries', s1.id), mainPlan)).toEqual(pair('food', s1.id));
  });
  it('leaves other pairs alone', () => {
    expect(rewrittenPair(pair('fuel', null), mainPlan)).toEqual(pair('fuel', null));
    expect(rewrittenPair({ categoryId: null, subcategoryId: null }, mainPlan)).toEqual({
      categoryId: null,
      subcategoryId: null,
    });
  });
  it('rewrites a Subcategory merge pair only where the Subcategory matches', () => {
    const tea = category('tea', { parentId: fuel.id });
    const plan = planCategoryMerge(coffee, tea, [...all, tea]);
    expect(rewrittenPair(pair('food', 'coffee'), plan)).toEqual(pair('fuel', 'tea'));
    expect(rewrittenPair(pair('food', null), plan)).toEqual(pair('food', null));
  });
  it('keeps the input type, so a Saved Title comes back a Saved Title', () => {
    const saved: SavedTitle = {
      id: 'st' as SavedTitleId,
      pattern: 'milk',
      matchMode: 'contains',
      categoryId: groceries.id,
      subcategoryId: s2.id,
      sortOrder: 0,
      createdAt: utcMillis(1),
    };
    const merged: SavedTitle = rewrittenPair(saved, mainPlan);
    expect(merged).toEqual({ ...saved, categoryId: food.id, subcategoryId: t0.id });
  });
});
