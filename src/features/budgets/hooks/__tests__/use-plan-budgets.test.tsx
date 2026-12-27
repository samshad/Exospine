import { openBinDatabase } from '@/db/testing/bin-fixture';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { wrapperFor } from '@/db/testing';
import type { BookScope } from '@/domain';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { usePlanBudgets } from '../use-plan-budgets';

const SCOPE: BookScope = { kind: 'all' };

describe('usePlanBudgets (FB5b)', () => {
  it('hands back the same model while its inputs are unchanged', async () => {
    const database = await openBinDatabase();
    await database.tracker.write('budget:seed', [budgetStatement(testBudget())]);
    const { result, rerender } = renderHook(() => usePlanBudgets(SCOPE), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.model?.live[0]?.rows[0]?.meter).toBeTruthy();
    });
    const first = result.current.model;
    rerender();
    rerender();
    expect(result.current.model).toBe(first);
  });
});
