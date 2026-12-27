import { useDeviceToday } from '@/components/domain';
import { useBooks } from '@/db';
import { useGoals, useGoalSavedTotalsList, useGoalTotalDisplay } from '@/db/goals';
import { useLoans } from '@/db/loans';
import { type BookScope, TOO_LARGE, type TotalAmount } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { type GoalsLoansCardPage, pickGoalsLoans, pinnedGoals } from '../model/goals-loans-card';

/** One Saved amount back from its key text; "too-large" stays too large, never NaN. */
const savedOf = (text: string): TotalAmount => (text === TOO_LARGE ? TOO_LARGE : Number(text));

/**
 * Container for the Overview Goals & Loans card: the open Goals (every Book) with the Saved of each
 * pinned one, and the open Loans of the Book scope. It is ready only once every read has settled.
 */
export function useGoalsLoansCard(scope: BookScope): GoalsLoansCardPage {
  const goals = useGoals();
  const loans = useLoans(scope);
  const books = useBooks();
  const today = useDeviceToday();
  const [display] = useGoalTotalDisplay();
  const pinned = useMemo(() => pinnedGoals(goals.data ?? []), [goals.data]);
  const savedReads = useGoalSavedTotalsList(pinned);
  const state = loadState([goals, loans, books, ...savedReads]);
  const { status } = state;
  // The Saved amounts as one string, so the pick below re-runs only when an amount changes.
  const savedKey = savedReads.map((read) => read.data?.saved ?? 0).join(',');
  const picked = useMemo(
    () =>
      status === 'ready'
        ? pickGoalsLoans({
            goals: goals.data ?? [],
            saved: savedKey === '' ? [] : savedKey.split(',').map(savedOf),
            loans: loans.data ?? [],
            today,
            display,
          })
        : { rows: [], more: 0, empty: null },
    [status, goals.data, loans.data, savedKey, today, display],
  );
  return { ...state, ...picked, books: books.data ?? [] };
}
