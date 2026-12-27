import { describe, expect, it } from 'vitest';
import {
  type Category,
  type RecentlyDeletedItem,
  type SavedTitle,
  buildDeleteBundle,
  checkRestore,
  repairedForRestore,
  utcMillis,
} from '../..';
import { NOW, category, ctx, entryItem } from './fixtures';

const food = category('food', { kind: 'income' });
const groceries = category('groceries', { parentId: food.id, kind: 'income' });
const milk = category('milk', { parentId: category('groceries').id });
const title = (id: string, categoryId: string, subcategoryId: string | null): SavedTitle =>
  ({
    id,
    pattern: id,
    matchMode: 'contains',
    categoryId,
    subcategoryId,
    sortOrder: 0,
    createdAt: utcMillis(1),
  }) as SavedTitle;

function milkItem(titles: SavedTitle[] = []): RecentlyDeletedItem {
  const [item] = buildDeleteBundle(
    [
      {
        type: 'category',
        category: milk,
        subcategories: [],
        savedTitles: titles,
        limits: [],
      },
    ],
    NOW,
    'g-milk',
  ).items;
  if (item === undefined) throw new Error('fixture');
  return item;
}

const parentOf = (item: RecentlyDeletedItem) =>
  item.payload.type === 'category' ? item.payload.category : null;

describe('repairedForRestore', () => {
  it('puts a Subcategory whose parent is now a Subcategory under that parent top main', () => {
    const repaired = repairedForRestore(milkItem(), [food, groceries]);
    expect(parentOf(repaired)).toMatchObject({ parentId: food.id, kind: 'income' });
  });

  it('gives the item Saved Titles the new pair', () => {
    const item = milkItem([title('a', 'groceries', 'milk'), title('b', 'food', 'groceries')]);
    const repaired = repairedForRestore(item, [food, groceries]);
    expect(
      repaired.payload.type === 'category' &&
        repaired.payload.savedTitles.map((t) => [t.categoryId, t.subcategoryId]),
    ).toEqual([
      ['food', 'milk'],
      ['food', 'milk'],
    ]);
  });

  it('leaves an item alone when the parent is still a main Category', () => {
    const item = milkItem();
    expect(repairedForRestore(item, [category('groceries'), food])).toBe(item);
  });

  it('leaves non-Category items alone', () => {
    const item = entryItem();
    expect(repairedForRestore(item, [food, groceries])).toBe(item);
  });

  it('is checked against the top main: ok, a taken name, an archived top main as any restore', () => {
    const live = (over: Partial<Category>[]) => [
      food,
      groceries,
      ...over.map((o) => ({ ...category('x'), ...o })),
    ];
    expect(checkRestore(milkItem(), ctx({ categories: live([]) }))).toEqual({ kind: 'ok' });
    const clash = { name: 'milk', parentId: food.id } as const;
    expect(checkRestore(milkItem(), ctx({ categories: live([clash]) }))).toEqual({
      kind: 'name-taken',
      name: 'milk',
    });
    const archivedFood = { ...food, isArchived: true };
    expect(checkRestore(milkItem(), ctx({ categories: [archivedFood, groceries] }))).toEqual({
      kind: 'ok',
    });
  });

  it("gives a restored Subcategory its main's current Kind after a Kind switch", () => {
    const main = category('main', { kind: 'expense' });
    const sub = category('sub', { parentId: main.id, kind: 'expense' });
    const [bin] = buildDeleteBundle(
      [{ type: 'category', category: sub, subcategories: [], savedTitles: [], limits: [] }],
      NOW,
      'g-sub',
    ).items;
    if (bin === undefined) throw new Error('fixture');
    const switched = { ...main, kind: 'income' as const };
    expect(parentOf(repairedForRestore(bin, [switched]))).toMatchObject({ kind: 'income' });
    expect(repairedForRestore(bin, [main])).toBe(bin);
  });
});
