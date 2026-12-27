import { useDeviceToday } from '@/components/domain';
import { useAccounts, useBooks, useCategories } from '@/db';
import {
  useGoal,
  useGoalEntries,
  useGoalEntryCount,
  useGoalSavedTotals,
  useGoalTotalDisplay,
  useLastContribution,
} from '@/db/goals';
import { type Goal, parseGoalId } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { newEntryForGoalPath } from '@/shared/lib/new-entry-address';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { type GoalDetailBody, goalDetailBody, wantsContribution } from '../model/goal-detail';
import { type ItemLookup, useItemLookup } from './use-item-page';
import { useLinkedEntries } from './use-linked-entries';

/** Finds the Goal named in the address; a bad, missing or binned one is "not found". */
export function useGoalLookup(rawId: string): ItemLookup<Goal> {
  return useItemLookup(rawId, parseGoalId, useGoal);
}

/** Container for one Goal's page: today (so deadlines roll over at midnight), the hero and the linked Entries. */
export function useGoalPage(goal: Goal) {
  const today = useDeviceToday();
  const [display, setDisplay] = useGoalTotalDisplay();
  const totals = useGoalSavedTotals(goal);
  const last = useLastContribution(goal.id);
  const entries = useGoalEntries(goal.id);
  const count = useGoalEntryCount(goal.id);
  const accounts = useAccounts();
  const categories = useCategories();
  const books = useBooks();
  const recurring = useRecurringDialog();
  const state = loadState([totals, last, entries, accounts, categories]);
  const saved = totals.data?.saved ?? null;
  const body: GoalDetailBody | null = useMemo(
    () => (saved === null ? null : goalDetailBody({ goal, saved, today, display })),
    [goal, saved, today, display],
  );
  const list = useLinkedEntries(entries);
  const lastContribution = last.data ?? null;
  return {
    ...state,
    recurring,
    body,
    ...list,
    count: count.data ?? null,
    books: books.data ?? [],
    // No amount; with no last Contribution it opens a Transfer. Null until that is read.
    addContributionTo:
      last.isSuccess || last.isError
        ? newEntryForGoalPath({ goalId: goal.id, last: lastContribution })
        : null,
    onToggle: () => {
      if (body !== null) void setDisplay(body.hero.toggleTo);
    },
  };
}

/**
 * The Recurring contribution dialog's open flag. A location state that asks for it opens the dialog
 * and is cleared at once, so Back, forward or a reload never reopens it (B25).
 */
function useRecurringDialog() {
  const location = useLocation();
  const navigate = useNavigate();
  const wants = wantsContribution(location.state);
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  // Opens when the state arrives; the effect below clears it, so a later render never asks again.
  if (wants !== asked) {
    setAsked(wants);
    if (wants) setOpen(true);
  }
  useEffect(() => {
    if (wants) void navigate(location.pathname, { replace: true, state: null });
  }, [wants, location.pathname, navigate]);
  return {
    open,
    show: () => {
      setOpen(true);
    },
    hide: () => {
      setOpen(false);
    },
  };
}
