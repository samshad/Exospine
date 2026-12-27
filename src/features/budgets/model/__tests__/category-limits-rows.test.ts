import { testBudget } from '@/db/testing/budget-fixture';
import { testCategory } from '@/db/testing';
import { DEFAULT_MARKS, type BudgetId, type CategoryId, type MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { limitsPage, type LimitsFormat } from '../category-limits-rows';
import { NO_LIMIT_TEXT } from '../category-limits-text';

const format: LimitsFormat = { money: (amount) => `$${String(amount)}`, marks: DEFAULT_MARKS };
const budgetId = 'budget-1' as BudgetId;
const cat = (n: number) => `cat-${String(n)}` as CategoryId;
const categories = [1, 2, 3].map((n) =>
  testCategory({ id: cat(n), name: `Cat ${String(n)}`, sortOrder: n }),
);
const share = (n: number, limitShare: number) => ({
  budgetId,
  categoryId: cat(n),
  limitAmount: null,
  limitShare,
});

describe('limitsPage', () => {
  it('counts a Subcategory share when only that Subcategory is named (rule E)', () => {
    const cats = [
      testCategory({ id: cat(1), name: 'Food' }),
      testCategory({ id: cat(2), name: 'Restaurants', parentId: cat(1) }),
    ];
    const budget = testBudget({
      amount: 10000 as MinorUnits,
      limitMode: 'percentage',
      includedCategoryIds: [cat(2)],
    });
    const { allocated } = limitsPage(budget, [share(1, 5000), share(2, 2500)], cats, format);
    expect(allocated.text).toBe('Allocated \u00b7 25% / 100%');
  });

  it('shows a stored 0 limit as No limit but keeps hasLimit (story 70)', () => {
    const fixed = testBudget({ amount: 10000 as MinorUnits });
    const zero = { budgetId, categoryId: cat(1), limitAmount: 0 as MinorUnits, limitShare: null };
    const row = limitsPage(fixed, [zero], categories, format).cards[0]?.main;
    expect(row).toMatchObject({ hasLimit: true, text: NO_LIMIT_TEXT });
    const percent = testBudget({ amount: 10000 as MinorUnits, limitMode: 'percentage' });
    const row2 = limitsPage(percent, [share(1, 0)], categories, format).cards[0]?.main;
    expect(row2).toMatchObject({ hasLimit: true, text: NO_LIMIT_TEXT });
  });

  it('adds up the stored shares in Percent mode, while money drives the red state (story 73)', () => {
    const budget = testBudget({ amount: 100 as MinorUnits, limitMode: 'percentage' });
    const limits = [1, 2, 3].map((n) => share(n, 3333));
    const { allocated } = limitsPage(budget, limits, categories, format);
    expect(allocated.text).toBe('Allocated \u00b7 99.99% / 100%');
    expect(allocated.over).toBe(false);
  });
});
