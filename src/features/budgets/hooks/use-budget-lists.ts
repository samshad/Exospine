import { deleteTexts, type RunRef, rowRuns } from '@/components/domain';
import {
  useArchiveBudget,
  useBudgetTotalsList,
  useDeleteBudget,
  useUnarchiveBudget,
  useUndoDeleteBudget,
} from '@/db/budgets';
import type { Budget, BudgetId, BudgetTotals, CivilDate } from '@/domain';
import {
  archiveFailedText,
  undoArchiveFailedText,
  unarchiveFailedText,
} from '@/shared/lib/manage-row-texts';
import { type LoadState, loadState, type RefetchableQuery } from '@/shared/lib/load-status';
import { useMemo, useState } from 'react';

import {
  archivedText,
  deletedText,
  deleteFailedText,
  restoredText,
} from '../model/budget-messages';
import { unarchived } from '../model/plan-budgets';

/** The Budget a run acts on: its id and the name the toasts show. */
export type BudgetRef = RunRef<BudgetId>;

/** The Archive, Restore and Delete runs with their Undo toasts, once for the editor and the Manage rows. */
export function useBudgetRuns() {
  const archive = useArchiveBudget();
  const unarchive = useUnarchiveBudget();
  const remove = useDeleteBudget();
  const undoDelete = useUndoDeleteBudget();
  const runs = rowRuns({
    archive: archive.mutateAsync,
    unarchive: unarchive.mutateAsync,
    remove: (budgetId) => remove.mutateAsync({ budgetId }),
    undoDelete: ({ itemId }) => undoDelete.mutateAsync({ itemId }),
    archivedText,
    archiveFailedText,
    undoArchiveFailedText,
    unarchivedText: restoredText,
    unarchiveFailedText,
    deletedText,
    deleteFailedText,
    undoDeleteFailedText: deleteTexts('budget').undoFailed,
  });
  return { archive: runs.archive, restore: runs.unarchive, remove: runs.remove };
}

/**
 * The current-period totals of every unarchived Budget in `budgets` (one `useQueries` call) by id,
 * and the load state of those plus `queries`. A total still on its way draws its row without a
 * meter, so only a failure counts against the state.
 */
export function useBudgetTotalsMap(
  budgets: readonly Budget[],
  today: CivilDate,
  queries: readonly RefetchableQuery[],
): { readonly totals: ReadonlyMap<BudgetId, BudgetTotals>; readonly state: LoadState } {
  const counted = useMemo(() => unarchived(budgets), [budgets]);
  const lists = useBudgetTotalsList(counted, today);
  const state = loadState([...queries, ...lists.filter((t) => t.isError || t.isSuccess)]);
  const next = new Map<BudgetId, BudgetTotals>();
  counted.forEach((budget, index) => {
    const data = lists[index]?.data;
    if (data !== undefined) next.set(budget.id, data);
  });
  return { totals: useSameMap(next), state };
}

/** The previous map while `next` holds the same values, so what is built from it can be memoised. */
function useSameMap<K, V>(next: ReadonlyMap<K, V>): ReadonlyMap<K, V> {
  const [kept, setKept] = useState(next);
  const same =
    kept.size === next.size && [...next].every(([key, value]) => kept.get(key) === value);
  if (same) return kept;
  setKept(next);
  return next;
}
