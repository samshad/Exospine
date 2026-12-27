import { testBook } from '@/db/testing';
import { testBudget } from '@/db/testing/budget-fixture';
import type { BookId, BudgetId, CivilDate, MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { planBudgets, rowOf } from '../plan-budgets';

const input = (books: ReturnType<typeof testBook>[], ids: [string, string][]) => ({
  budgets: ids.map(([id, bookId]) =>
    testBudget({ id: id as BudgetId, name: id, bookId: bookId as BookId }),
  ),
  books,
  today: '2026-12-12' as CivilDate,
  totals: new Map(),
  display: 'remaining' as const,
  precision: 0 as const,
});

describe('planBudgets Book group title (FB5b, owner item 4)', () => {
  it('names a group "Deleted book" when its Book is gone, never the raw id', () => {
    const home = testBook({ id: 'home' as BookId, name: 'Home', kind: 'personal', sortOrder: 0 });
    const shop = testBook({ id: 'shop' as BookId, name: 'Shop', sortOrder: 1 });
    const model = planBudgets(
      input(
        [home, shop],
        [
          ['a', 'gone-book-id'],
          ['b', 'shop'],
        ],
      ),
    );
    expect(model.live.map((group) => group.title)).toEqual(['Shop', 'Deleted book']);
  });
});

describe('rowOf red (P3: only an Expense Budget over its limit is red)', () => {
  const meterOf = (side: 'expense' | 'income') =>
    rowOf(testBudget({ side, amount: 1000 as MinorUnits }), {
      totals: new Map([[testBudget().id, { realized: 1500, scheduled: 0 }]]),
      display: 'remaining',
      precision: 0,
    }).meter;
  it('is red for an Expense Budget over its limit', () => {
    expect(meterOf('expense')).toMatchObject({
      lead: 500,
      word: 'over',
      red: true,
      band: 'over',
      warning: true,
    });
  });
  it('keeps the normal colour for an Income Budget above its target', () => {
    expect(meterOf('income')).toMatchObject({ lead: 500, word: 'above', red: false });
    expect(meterOf('income')).toMatchObject({ band: 'over', warning: false });
  });
});
