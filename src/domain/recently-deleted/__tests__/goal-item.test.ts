import { describe, expect, it } from 'vitest';
import {
  buildDeleteBundle,
  checkRestore,
  type CurrencyCode,
  type Goal,
  type GoalId,
  type MinorUnits,
  type RecentlyDeletedItem,
} from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { NOW, ctx, entryItem } from './fixtures';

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

function item(): RecentlyDeletedItem {
  const entries = [
    standardEntry({
      id: 's1' as never,
      status: 'scheduled',
      goalId: goal.id,
      bookId: 'biz' as never,
    }),
    standardEntry({ id: 's2' as never, status: 'scheduled', goalId: goal.id, categoryId: null }),
  ];
  const [first] = buildDeleteBundle([{ type: 'goal', goal, entries }], NOW, 'g1').items;
  if (first === undefined) throw new Error('fixture');
  return first;
}

describe('Goal bin item (stories 44 to 47)', () => {
  it('is one item holding the Goal and its Scheduled Entries, naming what they use', () => {
    const made = item();
    expect(made).toMatchObject({
      id: 'g1:goal1',
      itemType: 'goal',
      itemId: 'goal1',
      title: 'Holiday',
      amountMinor: 100000,
      currency: 'USD',
      categoryIds: ['food'],
      bookIds: ['biz', 'home'],
    });
    expect(made.accountIds).toEqual(['acc1']);
    expect(made.payload).toMatchObject({ type: 'goal', goal });
    expect(made.payload.type === 'goal' && made.payload.entries).toHaveLength(2);
  });

  it('writes one Delete Marker for the Goal and one per Scheduled Entry', () => {
    const entries = [standardEntry({ id: 's1' as never, status: 'scheduled', goalId: goal.id })];
    const { markers, items } = buildDeleteBundle([{ type: 'goal', goal, entries }], NOW, 'g1');
    expect(items).toHaveLength(1);
    expect(markers.map((m) => `${m.tableName}:${m.rowId}`)).toEqual(['goals:goal1', 'entries:s1']);
  });

  it('restores as is, and an Entry whose Goal is binned asks first (story 47)', () => {
    expect(checkRestore(item(), ctx())).toEqual({ kind: 'ok' });
    const linked = entryItem({ goalId: goal.id });
    expect(checkRestore(linked, ctx({ bin: [item()] }))).toEqual({
      kind: 'goal-in-recently-deleted',
      goalItemId: 'g1:goal1',
      goalName: 'Holiday',
    });
    expect(checkRestore(linked, ctx())).toEqual({ kind: 'ok' });
  });

  it('reports the Budget first when the Entry names a binned Budget and a binned Goal', () => {
    const budgetItem = {
      ...entryItem(),
      id: 'g9:bud',
      itemType: 'budget',
      itemId: 'bud1',
      title: 'Groceries',
    } as const;
    const linked = entryItem({ goalId: goal.id, manualBudgetId: 'bud1' });
    expect(checkRestore(linked, ctx({ bin: [item(), budgetItem] }))).toMatchObject({
      kind: 'budget-in-recently-deleted',
    });
  });
});
