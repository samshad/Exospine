import type { CurrencyCode } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useCustomCurrencyUsage } from '../hooks/use-custom-currencies';
import { useCreateBudget } from '../hooks/use-budget-writes';
import { useCreateGoal } from '../hooks/use-goal-writes';
import { newQueryClient } from '../hooks/query-client';
import { queryKeys } from '../hooks/query-keys';
import { openBinDatabase } from '../testing/bin-fixture';
import { testBudget } from '../testing/budget-fixture';
import { testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const XYZ = 'XYZ' as CurrencyCode;

it.each(['goal', 'budget'] as const)(
  'a saved %s makes the usage count read again',
  async (kind) => {
    const database = await openBinDatabase();
    const queryClient = newQueryClient();
    const wrapper = wrapperFor(database, queryClient);
    const key = queryKeys.entriesCustomCurrencyUsage('XYZ');
    const { result } = renderHook(
      () => ({
        usage: useCustomCurrencyUsage(XYZ),
        goal: useCreateGoal(),
        budget: useCreateBudget(),
      }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.usage.data).toBe(0);
    });
    const reads = () => queryClient.getQueryState(key)?.dataUpdateCount;
    expect(reads()).toBe(1);
    await act(async () => {
      await (kind === 'goal'
        ? result.current.goal.mutateAsync(testGoal({ currency: XYZ }))
        : result.current.budget.mutateAsync(testBudget({ currency: XYZ })));
    });
    await waitFor(() => {
      expect(reads()).toBe(2);
    });
  },
);
