import { describe, expect, it } from 'vitest';
import { mergeBinItem } from '../category-merge-budget';
import {
  buildDeleteBundle,
  levelMoveBinItem,
  planLevelMove,
  planCategoryMerge,
  utcMillis,
  type Category,
  type CategoryId,
  type RecentlyDeletedItem,
  type SavedTitle,
  type SavedTitleId,
} from '../..';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { loan as loanFixture } from '../../loans/__tests__/loan-fixtures';
import { NOW, transferHalves } from '../../recently-deleted/__tests__/fixtures';

const food = category('food', { name: 'Food' });
const groceries = category('groceries', { name: 'Groceries' });
const pizza = category('pizza', { name: 'Pizza', parentId: food.id });
const pasta = category('pasta', { name: 'Pasta', parentId: groceries.id });
const fresh = category('fresh', { name: 'Fresh', parentId: groceries.id });
const other = category('other', { name: 'Other' });
const all = [food, groceries, pizza, pasta, fresh, other];

// groceries merges into food; pasta joins pizza only when names match, so rename for the join case.
const mainPlan = planCategoryMerge(groceries, food, all);
const joinRows = [
  food,
  groceries,
  pizza,
  category('p2', { name: 'pizza', parentId: groceries.id }),
];
const joinPlan = planCategoryMerge(groceries, food, joinRows);
const subPlan = planCategoryMerge(pasta, pizza, all);

const bin = (target: Parameters<typeof buildDeleteBundle>[0][number]): RecentlyDeletedItem => {
  const item = buildDeleteBundle([target], NOW, 'g').items[0];
  if (!item) throw new Error('fixture');
  return item;
};
const entryItem = (over = {}, categoryName: string | null = 'Groceries') =>
  bin({ type: 'entry', entry: standardEntry(over), categoryName });
const title = (over: Partial<SavedTitle> = {}): SavedTitle => ({
  id: 'st1' as SavedTitleId,
  pattern: 'milk',
  matchMode: 'contains',
  categoryId: groceries.id,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(1),
  ...over,
});
const categoryItem = (main: Category, subs: Category[], savedTitles: SavedTitle[] = []) =>
  bin({ type: 'category', category: main, subcategories: subs, savedTitles, limits: [] });

describe('mergeBinItem', () => {
  describe('Entry items', () => {
    it('rewrites the pair and rebuilds the Category ids', () => {
      const item = entryItem({ categoryId: groceries.id, subcategoryId: pasta.id, title: 'Milk' });
      const merged = mergeBinItem(item, mainPlan);
      expect(merged?.payload).toMatchObject({
        entry: { categoryId: 'food', subcategoryId: 'pasta' },
      });
      expect(merged?.categoryIds).toEqual(['food', 'pasta']);
    });
    it('rewrites a joined Subcategory id', () => {
      const item = entryItem({ categoryId: groceries.id, subcategoryId: 'p2', title: 'Milk' });
      expect(mergeBinItem(item, joinPlan)?.categoryIds).toEqual(['food', 'pizza']);
    });
    it('rewrites a Subcategory merge across mains', () => {
      const item = entryItem({ categoryId: groceries.id, subcategoryId: pasta.id, title: 'Milk' });
      expect(mergeBinItem(item, subPlan)?.categoryIds).toEqual(['food', 'pizza']);
    });
    it('OD4: an untitled Entry takes the target main name', () => {
      const item = entryItem({ categoryId: groceries.id, title: '' });
      expect(item.title).toBe('Groceries');
      expect(mergeBinItem(item, mainPlan)?.title).toBe('Food');
    });
    it('OD4: an untitled Entry under a merged Subcategory takes the target main name', () => {
      const item = entryItem({ categoryId: groceries.id, subcategoryId: pasta.id, title: '' });
      expect(mergeBinItem(item, subPlan)?.title).toBe('Food');
    });
    it('OD4: an Entry with its own title keeps it', () => {
      const item = entryItem({ categoryId: groceries.id, title: 'Groceries' });
      expect(mergeBinItem(item, mainPlan)?.title).toBe('Groceries');
    });
    it('gives null for an Entry the merge does not touch', () => {
      expect(mergeBinItem(entryItem({ categoryId: other.id }), mainPlan)).toBeNull();
      expect(mergeBinItem(entryItem({ categoryId: null }), mainPlan)).toBeNull();
    });
  });

  describe('transfer items', () => {
    it('rewrites the pair on each half', () => {
      const [a, b] = transferHalves();
      const halves = [{ ...a, categoryId: groceries.id }, b] as const;
      const item = bin({ type: 'transfer', halves, fromName: 'A', toName: 'B' });
      const merged = mergeBinItem(item, mainPlan);
      expect(merged?.payload).toMatchObject({ halves: [{ categoryId: 'food' }, b] });
      expect(merged?.title).toBe(item.title);
      expect(merged?.categoryIds).toEqual(item.categoryIds);
    });
    it('gives null when no half names the source', () => {
      const halves = transferHalves();
      const item = bin({ type: 'transfer', halves, fromName: 'A', toName: 'B' });
      expect(mergeBinItem(item, mainPlan)).toBeNull();
    });
  });

  describe('Category items', () => {
    it('names the target as parent of a deleted Subcategory of the source', () => {
      const merged = mergeBinItem(categoryItem(fresh, []), mainPlan);
      expect(merged?.payload).toMatchObject({ category: { id: 'fresh', parentId: 'food' } });
    });
    it('rewrites the Saved Titles pairs', () => {
      const item = categoryItem(fresh, [], [title({ subcategoryId: pasta.id })]);
      expect(mergeBinItem(item, mainPlan)?.payload).toMatchObject({
        savedTitles: [{ categoryId: 'food', subcategoryId: 'pasta' }],
      });
    });
    it('gives null for a Category the merge does not touch', () => {
      expect(mergeBinItem(categoryItem(other, []), mainPlan)).toBeNull();
      expect(mergeBinItem(categoryItem(fresh, []), subPlan)).toBeNull();
    });
  });

  describe('Loan items', () => {
    const loanItem = (countedCategoryId: CategoryId | null, categoryId: CategoryId | null) =>
      bin({
        type: 'loan',
        loan: { ...loanFixture(), countedCategoryId },
        entries: [standardEntry({ categoryId, subcategoryId: null })],
      });
    it('moves the counted Category and the row pairs, and rebuilds the Category ids', () => {
      const merged = mergeBinItem(loanItem(groceries.id, groceries.id), mainPlan);
      expect(merged?.payload).toMatchObject({
        loan: { countedCategoryId: 'food' },
        entries: [{ categoryId: 'food' }],
      });
      expect(merged?.categoryIds).toEqual(['food']);
    });
    it('moves the counted Category alone when the rows hold none', () => {
      const merged = mergeBinItem(loanItem(groceries.id, null), mainPlan);
      expect(merged?.payload).toMatchObject({ loan: { countedCategoryId: 'food' } });
      expect(merged?.categoryIds).toEqual(['food']);
    });
    it('gives null for a Loan the merge does not touch', () => {
      expect(mergeBinItem(loanItem(other.id, null), mainPlan)).toBeNull();
      expect(mergeBinItem(loanItem(null, null), mainPlan)).toBeNull();
    });
  });

  it('gives no change for Account and Book items', () => {
    const account = bin({
      type: 'account',
      account: {
        id: 'a1',
        name: 'Cash',
        defaultBookId: null,
      } as never,
    });
    expect(mergeBinItem(account, mainPlan)).toBeNull();
    const book = { ...account, itemType: 'book', payload: { type: 'book', book: {} } } as never;
    expect(mergeBinItem(book, mainPlan)).toBeNull();
  });
});

describe('levelMoveBinItem', () => {
  const planFor = (categoryId: string, parentId: CategoryId | null) => {
    const plan = planLevelMove({ categoryId: categoryId as CategoryId, parentId }, all);
    if (!plan.ok) throw new Error(plan.error);
    return plan.value;
  };

  it('a Subcategory made a main: its deleted Entry takes (itself, none)', () => {
    const moved = levelMoveBinItem(
      entryItem({ categoryId: food.id, subcategoryId: pizza.id }),
      planFor('pizza', null),
    );
    expect(moved?.payload).toMatchObject({ entry: { categoryId: 'pizza', subcategoryId: null } });
    expect(moved?.categoryIds).toEqual(['pizza']);
  });

  it('a main made a Subcategory: its deleted Entry takes (parent, itself)', () => {
    const moved = levelMoveBinItem(entryItem({ categoryId: other.id }), planFor('other', food.id));
    expect(moved?.payload).toMatchObject({ entry: { categoryId: 'food', subcategoryId: 'other' } });
  });

  it('rewrites deleted Saved Titles and leaves other items alone', () => {
    const moved = levelMoveBinItem(
      categoryItem(
        groceries,
        [pasta],
        [title({ categoryId: groceries.id, subcategoryId: pasta.id })],
      ),
      planFor('pasta', null),
    );
    expect(moved?.payload).toMatchObject({
      savedTitles: [{ categoryId: 'pasta', subcategoryId: null }],
    });
    expect(levelMoveBinItem(entryItem({ categoryId: food.id }), planFor('pizza', null))).toBeNull();
  });
});
