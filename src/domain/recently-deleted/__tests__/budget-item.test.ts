import { describe, expect, it } from 'vitest';
import { type BudgetLimit, buildDeleteBundle, checkRestore, type RecentlyDeletedItem } from '../..';
import {
  budget,
  bookId,
  budgetId,
  catId,
  accId,
  money,
} from '../../budgets/__tests__/budget-fixtures';
import { rewriteBinItem } from '../../categories/category-merge-budget';
import { NOW, ctx } from './fixtures';

const limit: BudgetLimit = {
  budgetId: budgetId('bud1'),
  categoryId: catId('food'),
  limitAmount: money(1000),
  limitShare: null,
};

function item(over: Parameters<typeof budget>[0] = {}): RecentlyDeletedItem {
  const target = {
    type: 'budget' as const,
    budget: budget({ accountIds: [accId('chequing')], ...over }),
    limits: [limit],
    manualEntryIds: ['m1'],
    excludedEntryIds: ['x1'],
  };
  const [first] = buildDeleteBundle([target], NOW, 'g1').items;
  if (first === undefined) throw new Error('fixture');
  return first;
}

describe('Budget bin item (stories 33, 35)', () => {
  it('keeps the Budget, its limits and the linked Entry ids, and names what it uses', () => {
    expect(item({ includedCategoryIds: [catId('rent')] })).toMatchObject({
      itemType: 'budget',
      itemId: 'bud1',
      title: 'Groceries',
      payload: {
        type: 'budget',
        limits: [limit],
        manualEntryIds: ['m1'],
        excludedEntryIds: ['x1'],
      },
      accountIds: ['chequing'],
      categoryIds: ['rent', 'food'],
      bookIds: [budget().bookId],
      amountMinor: budget().amount,
      currency: budget().currency,
    });
  });

  it('writes one Delete Marker, for the Budget, and none for its limits', () => {
    const target = {
      type: 'budget' as const,
      budget: budget(),
      limits: [limit],
      manualEntryIds: [],
      excludedEntryIds: [],
    };
    const { markers } = buildDeleteBundle([target], NOW, 'g1');
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({
      id: 'g1:budgets:bud1',
      tableName: 'budgets',
      rowId: 'bud1',
    });
  });

  it('restores as is (its Book, Categories and Accounts are held by the delete guards), and a Category rewrite leaves it alone', () => {
    expect(checkRestore(item(), ctx())).toEqual({ kind: 'ok' });
    expect(checkRestore(item({ bookId: bookId('gone') }), ctx())).toEqual({ kind: 'ok' });
    expect(rewriteBinItem(item(), { remaps: [], pairRewrite: null })).toBeNull();
  });
});
