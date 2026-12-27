// A group of anything but Entries and Transfers holds one item, which the guard of its Restore and
// Undo relies on (#738). The other group builders (bulk delete, Account close) take only Entries.
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { CivilDate, EntryId, LoanId } from '@/domain';

import { useDeleteBudget } from '../hooks/use-budget-writes';
import { useDeleteGoal } from '../hooks/use-goal-delete';
import { useDeleteLoan } from '../hooks/use-loan-delete';
import { createEntryStatement } from '../repositories/entries-repository';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';

it('a Goal, a Loan with its rows and a Budget each leave one item in their group', async () => {
  const database = await openBinDatabase();
  const [goal, loan, budget] = [testGoal(), testLoan(), testBudget()];
  const later = { status: 'scheduled' as const, occurredOn: '2099-01-01' as CivilDate };
  await writeBin(database, [
    goalStatement(goal),
    loanStatement(loan),
    budgetStatement(budget),
    createEntryStatement(testEntry({ id: 'g-e' as EntryId, goalId: 'goal-1', ...later })),
    createEntryStatement(loanRow('l-p', 'loan-1' as LoanId, 'loan-principal', 1000)),
    createEntryStatement(loanRow('l-i', 'loan-1' as LoanId, 'loan-payment', 200, later)),
  ]);
  const { result } = renderHook(
    () => ({ goal: useDeleteGoal(), loan: useDeleteLoan(), budget: useDeleteBudget() }),
    { wrapper: wrapperFor(database) },
  );

  await act(() => result.current.goal.mutateAsync({ goalId: goal.id }));
  await act(() => result.current.loan.mutateAsync({ loanId: loan.id }));
  await act(() => result.current.budget.mutateAsync({ budgetId: budget.id }));

  const groups = await database.client.query<{ n: number }>(
    'SELECT COUNT(*) AS n FROM recently_deleted GROUP BY group_id',
  );
  expect(groups).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }]);
});
