import { describe, expect, it } from 'vitest';
import { buildDeleteBundle } from '../..';
import { NOW, book, category, chequing, standardEntry, transferHalves } from './fixtures';

const one = (target: Parameters<typeof buildDeleteBundle>[0][number]) =>
  buildDeleteBundle([target], NOW, 'g').items[0];

describe('item payloads', () => {
  it('entry keeps the whole Entry', () => {
    const entry = standardEntry();
    expect(one({ type: 'entry', entry, categoryName: null })?.payload).toEqual({
      type: 'entry',
      entry,
    });
  });

  it('transfer keeps both halves', () => {
    const halves = transferHalves();
    const item = one({ type: 'transfer', halves, fromName: 'A', toName: 'B' });
    expect(item?.payload).toEqual({ type: 'transfer', halves });
  });

  it('account keeps the Account and names its default Book', () => {
    const owner = { ...chequing, defaultBookId: book('biz').id };
    const item = one({ type: 'account', account: owner });
    expect(item).toMatchObject({
      itemType: 'account',
      payload: { type: 'account', account: owner },
      title: 'chequing',
      accountIds: ['chequing'],
      bookIds: ['biz'],
      amountMinor: null,
    });
  });

  it('category keeps its Subcategories and Saved Titles, with a marker for each', () => {
    const food = category('food');
    const sub = category('pizza', { parentId: food.id });
    const saved = {
      id: 's1' as never,
      pattern: 'pizza',
      matchMode: 'contains' as const,
      categoryId: food.id,
      subcategoryId: sub.id,
      sortOrder: 0,
      createdAt: NOW,
    };
    const bundle = buildDeleteBundle(
      [
        {
          type: 'category',
          category: food,
          subcategories: [sub],
          savedTitles: [saved],
          limits: [],
        },
      ],
      NOW,
      'g',
    );
    expect(bundle.items[0]?.payload).toEqual({
      type: 'category',
      category: food,
      subcategories: [sub],
      savedTitles: [saved],
      limits: [],
    });
    expect(bundle.items[0]?.categoryIds).toEqual(['food', 'pizza']);
    expect(bundle.markers.map((marker) => marker.tableName)).toEqual([
      'categories',
      'categories',
      'saved_titles',
    ]);
  });

  it('book keeps the Book', () => {
    const biz = book('biz');
    const item = one({ type: 'book', book: biz });
    expect(item).toMatchObject({ payload: { type: 'book', book: biz }, bookIds: ['biz'] });
  });
});
