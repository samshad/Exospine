import { describe, expect, it } from 'vitest';
import {
  buildDeleteBundle,
  type CurrencyCode,
  type Goal,
  type GoalId,
  type MinorUnits,
  type RecentlyDeletedItem,
} from '../..';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { loan } from '../../loans/__tests__/loan-fixtures';
import { NOW } from '../../recently-deleted/__tests__/fixtures';
import { rewriteBinItemExceptBudget } from '../category-id-rewrite';
import { planCategoryMerge } from '../category-merge';

const goal: Goal = {
  id: 'goal1' as GoalId,
  name: 'Holiday',
  currency: 'USD' as CurrencyCode,
  targetAmount: 100000 as MinorUnits,
  targetDate: null,
  colour: null,
  icon: null,
  emoji: null,
  isPinned: true,
  isArchived: false,
  sortOrder: 0,
};
const food = category('food', { name: 'Food' });
const groceries = category('groceries', { name: 'Groceries' });
const plan = planCategoryMerge(groceries, food, [food, groceries]);

function goalItem(categoryId: string | null): RecentlyDeletedItem {
  const entries = [
    standardEntry({
      id: 's1' as never,
      status: 'scheduled',
      goalId: goal.id,
      categoryId: categoryId as never,
    }),
  ];
  const [first] = buildDeleteBundle([{ type: 'goal', goal, entries }], NOW, 'g1').items;
  if (first === undefined) throw new Error('fixture');
  return first;
}

describe('rewriteBinItemExceptBudget, Goal item', () => {
  it('rewrites each payload Entry Category and refreshes the Category ids', () => {
    const next = rewriteBinItemExceptBudget(goalItem('groceries'), plan);
    expect(next?.categoryIds).toEqual(['food']);
    expect(next?.payload.type === 'goal' && next.payload.entries[0]?.categoryId).toBe('food');
    expect(next?.payload.type === 'goal' && next.payload.goal).toEqual(goal);
  });

  it('returns null when nothing in it changes', () => {
    expect(rewriteBinItemExceptBudget(goalItem('other'), plan)).toBeNull();
    expect(rewriteBinItemExceptBudget(goalItem(null), plan)).toBeNull();
  });
});

describe('rewriteBinItemExceptBudget, Loan item', () => {
  it('rewrites the interest Category of a Loan that has no Entry', () => {
    const [item] = buildDeleteBundle(
      [{ type: 'loan', loan: loan({ interestCategoryId: groceries.id }), entries: [] }],
      NOW,
      'g1',
    ).items;
    if (item === undefined) throw new Error('fixture');
    const next = rewriteBinItemExceptBudget(item, plan);
    expect(next?.payload).toMatchObject({ loan: { interestCategoryId: 'food' } });
    expect(next?.categoryIds).toEqual(['food']);
  });
});
