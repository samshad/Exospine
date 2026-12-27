/** Switched back while the check of a switch that was saved late has not read yet (#700). */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useConvertAllLimits } from '../hooks/use-budget-limit-writes';
import { wrapperFor } from '../testing/query-wrapper';
import { budget, open } from './category-merge-guard-setup';

describe('a switch to Percent saved late, then a switch to Amount', () => {
  it('stays in Amount: the late check never switches it again', async () => {
    const app = await open();
    const render = () =>
      renderHook(() => useConvertAllLimits(), { wrapper: wrapperFor(app.database) }).result;
    const first = render();
    await app.keep(() => first.current.mutateAsync({ budgetId: budget.id, toMode: 'percentage' }));

    // The next read of the Budget is the check of the switch, once it is saved.
    let checking = false;
    let answer: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      answer = done;
    });
    const { client } = app.database;
    const read = client.query.bind(client);
    client.query = async (sql, params) => {
      if (!checking && sql.includes('FROM budgets WHERE id = ?')) {
        checking = true;
        await gate;
      }
      return read(sql, params);
    };
    await app.storageBack();
    expect(checking).toBe(true);

    const second = render();
    await act(async () => {
      await second.current.mutateAsync({ budgetId: budget.id, toMode: 'fixed' });
    });
    await act(async () => {
      answer();
      await new Promise((done) => setTimeout(done, 100));
    });
    expect((await app.stored()).budget.limitMode).toBe('fixed');
  });
});
