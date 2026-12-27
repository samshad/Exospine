import { describe, expect, it } from 'vitest';
import type { BudgetId, Entry, MinorUnits } from '../..';
import {
  buildDeleteBundle,
  deleteMarker,
  entryCategoryIds,
  transferDeleteTarget,
  utcMillis,
} from '../..';
import { NOW, category, chequing, savings, standardEntry, transferHalves } from './fixtures';

describe('buildDeleteBundle', () => {
  it('turns a Category with limits into one item with one marker per limit', () => {
    const food = category('food');
    const limits = [
      {
        budgetId: 'bud' as BudgetId,
        categoryId: food.id,
        limitAmount: 500 as MinorUnits,
        limitShare: null,
      },
    ];
    const bundle = buildDeleteBundle(
      [{ type: 'category', category: food, subcategories: [], savedTitles: [], limits }],
      NOW,
      'g3',
    );
    expect(bundle.items[0]?.payload).toMatchObject({ type: 'category', limits });
    expect(bundle.markers.map((marker) => [marker.tableName, marker.rowId, marker.id])).toEqual([
      ['categories', 'food', 'g3:categories:food'],
      ['budget_category_limits', 'bud:food', 'g3:budget_category_limits:bud:food'],
    ]);
  });

  it('turns a Standard Entry into one item and one marker in one group', () => {
    const entry = standardEntry({ updatedAt: utcMillis(1_000) });
    const bundle = buildDeleteBundle([{ type: 'entry', entry, categoryName: 'Food' }], NOW, 'g1');
    expect(bundle.groupId).toBe('g1');
    expect(bundle.items).toHaveLength(1);
    expect(bundle.items[0]).toMatchObject({
      itemType: 'entry',
      itemId: entry.id,
      groupId: 'g1',
      title: 'Lunch',
      amountMinor: 1250,
      currency: 'USD',
      entryDate: '2026-12-12',
      deletedAt: NOW,
    });
    expect(bundle.markers).toEqual([
      { id: `g1:entries:${entry.id}`, tableName: 'entries', rowId: entry.id, deletedAt: NOW },
    ]);
  });

  it('turns a Transfer into one item holding both halves and one marker per half', () => {
    const halves = transferHalves();
    const bundle = buildDeleteBundle(
      [{ type: 'transfer', halves, fromName: 'Chequing', toName: 'Savings' }],
      NOW,
      'g2',
    );
    expect(bundle.items).toHaveLength(1);
    expect(bundle.items[0]?.payload).toEqual({ type: 'transfer', halves });
    expect(bundle.items[0]?.itemId).toBe('group-1');
    expect(bundle.items[0]?.accountIds).toEqual([chequing.id, savings.id]);
    expect(bundle.markers.map((marker) => marker.rowId)).toEqual(halves.map((half) => half.id));
  });

  it('a Transfer with one half left is still one item with one marker', () => {
    const [out] = transferHalves();
    const bundle = buildDeleteBundle(
      [{ type: 'transfer', halves: [out], fromName: 'A', toName: 'B' }],
      NOW,
      'g3',
    );
    expect(bundle.items).toHaveLength(1);
    expect(bundle.markers).toHaveLength(1);
  });

  it('gives many Entries one group, one item each and one marker per row', () => {
    const a = standardEntry({ id: 'a' as never });
    const b = standardEntry({ id: 'b' as never });
    const bundle = buildDeleteBundle(
      [
        { type: 'entry', entry: a, categoryName: null },
        { type: 'entry', entry: b, categoryName: null },
      ],
      NOW,
      'g4',
    );
    expect(bundle.items.map((item) => item.groupId)).toEqual(['g4', 'g4']);
    expect(new Set(bundle.items.map((item) => item.id)).size).toBe(2);
    expect(bundle.markers).toHaveLength(2);
  });

  it('stamps the marker at least 1 ms after the row when its clock ran ahead', () => {
    const entry = standardEntry({ updatedAt: utcMillis(NOW + 500) });
    const bundle = buildDeleteBundle([{ type: 'entry', entry, categoryName: null }], NOW, 'g5');
    expect(bundle.markers[0]?.deletedAt).toBe(NOW + 501);
    expect(bundle.items[0]?.deletedAt).toBe(NOW + 501);
  });

  it('stamps a Transfer item with the later of its markers', () => {
    const [out, into] = transferHalves();
    const ahead = { ...into, updatedAt: utcMillis(NOW + 9) };
    const bundle = buildDeleteBundle(
      [{ type: 'transfer', halves: [out, ahead], fromName: 'A', toName: 'B' }],
      NOW,
      'g6',
    );
    expect(bundle.markers.map((marker) => marker.deletedAt)).toEqual([NOW, NOW + 10]);
    expect(bundle.items[0]?.deletedAt).toBe(NOW + 10);
  });

  describe('title', () => {
    const titleOf = (title: string, categoryName: string | null) =>
      buildDeleteBundle(
        [{ type: 'entry', entry: standardEntry({ title }), categoryName }],
        NOW,
        'g',
      ).items[0]?.title;

    it('is the Entry title, else its Category name, else No category', () => {
      expect(titleOf('Lunch', 'Food')).toBe('Lunch');
      expect(titleOf('', 'Food')).toBe('Food');
      expect(titleOf('', null)).toBe('No category');
    });

    it('is From → To for a Transfer', () => {
      const bundle = buildDeleteBundle(
        [{ type: 'transfer', halves: transferHalves(), fromName: 'Chequing', toName: 'Savings' }],
        NOW,
        'g',
      );
      expect(bundle.items[0]?.title).toBe('Chequing → Savings');
    });
  });

  it('records the Account, Category and Book ids an Entry names', () => {
    const entry = standardEntry({
      accountId: chequing.id,
      categoryId: category('food').id,
      subcategoryId: category('pizza').id,
    });
    const item = buildDeleteBundle([{ type: 'entry', entry, categoryName: null }], NOW, 'g')
      .items[0];
    expect(item?.accountIds).toEqual([chequing.id]);
    expect(item?.categoryIds).toEqual(['food', 'pizza']);
    expect(item?.bookIds).toEqual([entry.bookId]);
  });
});

describe('deleteMarker', () => {
  it('builds prefix:table:rowId, stamped past the row', () => {
    expect(
      deleteMarker('g1', { table: 'entries', id: 'e1', updatedAt: 2_000 }, utcMillis(1_000)),
    ).toEqual({
      id: 'g1:entries:e1',
      tableName: 'entries',
      rowId: 'e1',
      deletedAt: 2_001,
    });
  });

  it('is now when the row is older', () => {
    expect(
      deleteMarker('g1', { table: 'entries', id: 'e1', updatedAt: 10 }, utcMillis(1_000)),
    ).toEqual({
      id: 'g1:entries:e1',
      tableName: 'entries',
      rowId: 'e1',
      deletedAt: 1_000,
    });
  });
});

describe('entryCategoryIds', () => {
  it('lists the main then the sub, skipping empty ones', () => {
    const id = (c: string | null) => standardEntry({ categoryId: c as never, subcategoryId: null });
    expect(entryCategoryIds(id('food'))).toEqual(['food']);
    expect(entryCategoryIds(id(null))).toEqual([]);
    expect(
      entryCategoryIds(standardEntry({ categoryId: 'a' as never, subcategoryId: 'b' as never })),
    ).toEqual(['a', 'b']);
  });
});

describe('transferDeleteTarget', () => {
  const [out, into] = transferHalves();
  const nameOf = (half: Entry | undefined) => (half === undefined ? null : half.id);

  it('orders a complete pair From first and names each half', () => {
    expect(transferDeleteTarget([into, out], nameOf)).toEqual({
      type: 'transfer',
      halves: [out, into],
      fromName: out.id,
      toName: into.id,
    });
  });

  it('keeps the one half left and names the missing side "Other account"', () => {
    expect(transferDeleteTarget([into], nameOf)).toMatchObject({
      halves: [into],
      fromName: 'Other account',
      toName: into.id,
    });
  });
});
