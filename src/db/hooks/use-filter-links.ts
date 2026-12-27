import { filterLinkList, type BookScope, type EntryFilter, type Goal, type Loan } from '@/domain';
import { useMemo } from 'react';

import { useArchivedGoals, useGoals } from './use-goals';
import { useArchivedLoans, useLoans } from './use-loans';

/**
 * The Goals and Loans for the Entries filter. Open ones load when the panel opens or the filter
 * holds ids of that kind; archived ones only for ids (they show while picked, as Budgets do).
 */
export function useFilterLinks(
  scope: BookScope,
  filter: EntryFilter,
  panelOpen: boolean,
): { goals: readonly Goal[] | undefined; loans: readonly Loan[] | undefined } {
  const goalIds = filter.goalIds.length > 0;
  const loanIds = filter.loanIds.length > 0;
  const openGoals = useGoals(panelOpen || goalIds);
  const archivedGoals = useArchivedGoals(goalIds);
  const openLoans = useLoans(scope, panelOpen || loanIds);
  const archivedLoans = useArchivedLoans(scope, loanIds);
  const goals = useMemo(
    () => filterLinkList(openGoals.data, archivedGoals.data, goalIds),
    [openGoals.data, archivedGoals.data, goalIds],
  );
  const loans = useMemo(
    () =>
      filterLinkList(
        openLoans.data?.map((row) => row.loan),
        archivedLoans.data?.map((row) => row.loan),
        loanIds,
      ),
    [openLoans.data, archivedLoans.data, loanIds],
  );
  return { goals, loans };
}
