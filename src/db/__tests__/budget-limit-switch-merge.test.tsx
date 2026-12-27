/** Switching the limit mode while a Category merge that changes a limit still waits (#700). */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useConvertAllLimits } from '../hooks/use-budget-limit-writes';
import { wrapperFor } from '../testing/query-wrapper';
import { budget, limitOn, open, source, target } from './category-merge-guard-setup';

describe('a Category merge made while a switch to Percent waits', () => {
  it('lands first, and the switch converts what it added up', async () => {
    const app = await open();
    await act(async () => {
      await app.hooks().setLimit.mutateAsync(limitOn(target.id, 10000));
      await app.hooks().setLimit.mutateAsync(limitOn(source.id, 5000));
    });
    const { result } = renderHook(() => useConvertAllLimits(), {
      wrapper: wrapperFor(app.database),
    });
    await app.keep(() => result.current.mutateAsync({ budgetId: budget.id, toMode: 'percentage' }));
    await app.keep(app.mergeCategory);
    await app.storageBack();
    expect((await app.stored()).budget.limitMode).toBe('percentage');
    // 150.00 of 500.00.
    expect((await app.stored()).limits).toEqual([
      { budgetId: budget.id, categoryId: target.id, limitAmount: null, limitShare: 3000 },
    ]);
  });
});

describe('a switch to Percent behind a waiting Category merge', () => {
  it('keeps what the merge added to the limit', async () => {
    const app = await open();
    // 100.00 on the target and 50.00 on the source, of a Budget of 500.00.
    await act(async () => {
      await app.hooks().setLimit.mutateAsync(limitOn(target.id, 10000));
      await app.hooks().setLimit.mutateAsync(limitOn(source.id, 5000));
    });
    const { result } = renderHook(() => useConvertAllLimits(), {
      wrapper: wrapperFor(app.database),
    });
    await app.keep(app.mergeCategory);
    await act(async () => {
      await result.current
        .mutateAsync({ budgetId: budget.id, toMode: 'percentage' })
        .catch(() => undefined);
    });
    await app.storageBack();
    expect((await app.stored()).budget.limitMode).toBe('percentage');
    // 150.00 of 500.00.
    expect((await app.stored()).limits).toEqual([
      { budgetId: budget.id, categoryId: target.id, limitAmount: null, limitShare: 3000 },
    ]);
  });
});
