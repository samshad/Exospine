import { testBook } from '@/db/testing';
import { testBudget } from '@/db/testing/budget-fixture';
import type { BookId, Budget, BudgetId, CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { cardGroups, pickBudgets } from '../model/budgets-card';
import { groupsOf, type RowInput } from '../model/plan-budgets';

const TODAY = '2026-12-12' as CivilDate;
const HOME = testBook({ id: 'home' as BookId, name: 'Home', sortOrder: 0 });
const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop', kind: 'business', sortOrder: 1 });
const budget = (id: string, over: Partial<Budget> = {}): Budget =>
  testBudget({ id: id as BudgetId, name: id, ...over });
const names = (list: readonly Budget[]) => list.map((b) => b.name);
const INPUT: RowInput = { totals: new Map(), display: 'remaining', precision: 0 };

describe('pickBudgets', () => {
  it('keeps pinned, unarchived Budgets that have not ended', () => {
    const pick = pickBudgets(
      [
        budget('a'),
        budget('unpinned', { isPinned: false }),
        budget('archived', { isArchived: true }),
        budget('ended', { endDate: '2026-12-01' as CivilDate }),
      ],
      [HOME],
      TODAY,
    );
    expect(names(pick.shown)).toEqual(['a']);
    expect(pick.empty).toBeNull();
  });

  it('orders by Book (switcher order) then Sort order, and caps at five with the rest counted', () => {
    const list = [
      budget('s1', { bookId: SHOP.id, sortOrder: 0 }),
      budget('h1', { sortOrder: 1 }),
      budget('h2', { sortOrder: 2 }),
      budget('h3', { sortOrder: 3 }),
      budget('h4', { sortOrder: 4 }),
      budget('h5', { sortOrder: 5 }),
    ];
    const pick = pickBudgets(list, [HOME, SHOP], TODAY);
    expect(names(pick.shown)).toEqual(['h1', 'h2', 'h3', 'h4', 'h5']);
    expect(pick.more).toBe(1);
  });

  it('decides the empty text from all unarchived Budgets', () => {
    expect(pickBudgets([], [HOME], TODAY).empty).toBe('No budgets yet. Make one in Plan.');
    expect(pickBudgets([budget('a', { isPinned: false })], [HOME], TODAY).empty).toBe(
      'Nothing pinned. Pin one in Plan.',
    );
    const ended = budget('e', { endDate: '2026-12-01' as CivilDate });
    expect(pickBudgets([ended, budget('u', { isPinned: false })], [HOME], TODAY).empty).toBe(
      'Your pinned budgets have ended. Pin one in Plan.',
    );
    expect(pickBudgets([budget('x', { isArchived: true })], [HOME], TODAY).empty).toBe(
      'No budgets yet. Make one in Plan.',
    );
  });
});

describe('cardGroups (D7)', () => {
  const books = [HOME, SHOP];
  it('has no heading when the rows shown come from one Book', () => {
    const groups = cardGroups([budget('h1'), budget('h2')], books, INPUT);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.title).toBeNull();
  });

  it('names each Book once the shown rows span more than one', () => {
    const groups = cardGroups([budget('h1'), budget('s1', { bookId: SHOP.id })], books, INPUT);
    expect(groups.map((g) => g.title)).toEqual(['Home', 'Shop']);
  });
});

describe('groupsOf heading rule', () => {
  it('lets the caller decide from the group count', () => {
    const list = [budget('h1'), budget('s1', { bookId: SHOP.id })];
    expect(groupsOf(list, [HOME, SHOP], INPUT, () => true).map((g) => g.title)).toEqual([
      'Home',
      'Shop',
    ]);
    expect(groupsOf(list, [HOME, SHOP], INPUT, () => false)).toHaveLength(1);
  });
});
