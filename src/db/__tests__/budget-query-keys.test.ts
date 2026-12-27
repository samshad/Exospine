import type { CategoryId, CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { queryKeys } from '../hooks/query-keys';
import { testBudget } from '../testing/budget-fixture';

const PERIOD = { from: '2026-05-01' as CivilDate, to: '2026-05-31' as CivilDate };

describe('Budget totals and counted query keys', () => {
  it.each(['budgetTotals', 'budgetCounted'] as const)(
    '%s ignores fields the count does not read',
    (name) => {
      const before = queryKeys[name](testBudget(), PERIOD);
      const after = queryKeys[name](
        testBudget({
          name: 'Renamed',
          colour: 3,
          isPinned: true,
          sortOrder: 9,
          limitMode: 'percentage',
        }),
        PERIOD,
      );
      expect(after).toEqual(before);
    },
  );

  it.each(['budgetTotals', 'budgetCounted'] as const)(
    '%s changes with each field the count reads',
    (name) => {
      const base = queryKeys[name](testBudget(), PERIOD);
      const changed = [
        testBudget({ side: 'income' }),
        testBudget({ kind: 'manual' }),
        testBudget({ countLoanEntries: true }),
        testBudget({ excludedCategoryIds: ['c1' as CategoryId] }),
      ];
      for (const budget of changed) {
        expect(queryKeys[name](budget, PERIOD)).not.toEqual(base);
      }
    },
  );
});
