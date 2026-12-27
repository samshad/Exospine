/** #702: the read hook in a test, shared by its two test files. */
import type { CivilDate } from '@/domain';
import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react';
import { expect, vi } from 'vitest';

import { useCountedQuestions } from '../hooks/use-counted-balances';
import { newQueryClient } from '../hooks/query-client';
import { queryKeys } from '../hooks/query-keys';
import { wrapperFor } from '../testing/query-wrapper';
import { type Answers, TODAY } from './counted-answer-setup';

/** The hook in a tab of its own: its own query client over the same database. */
export function open(app: Answers, today: CivilDate = TODAY) {
  const queries = newQueryClient();
  const view = renderHook((day: CivilDate) => useCountedQuestions(day), {
    initialProps: today,
    wrapper: wrapperFor(app.database, queries),
  });
  /** The view hears of a read one timer later. */
  const drawn = () => act(() => vi.advanceTimersByTimeAsync(1));
  const settled = async () => {
    await waitFor(() => {
      expect(queries.isFetching()).toBe(0);
    });
    await drawn();
  };
  /** As after any ledger change. */
  const refresh = async () => {
    await act(() => queries.invalidateQueries({ queryKey: queryKeys.accounts }));
    await drawn();
  };
  return { ...view, queries, refresh, settled };
}

export const figures = (view: ReturnType<typeof open>) =>
  view.result.current.map(({ accountId, counted, balanceOnDate }) => [
    accountId,
    counted,
    balanceOnDate,
  ]);

/** Counts the writes of the watch that reach the database. */
export function watchWrites(app: Answers) {
  const sent = vi.spyOn(app.client, 'transaction');
  return () =>
    sent.mock.calls.filter(([statements]) =>
      statements.some(({ params }) => params?.[0] === 'countedBalances'),
    ).length;
}
