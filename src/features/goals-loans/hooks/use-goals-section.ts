import { useDeviceToday } from '@/components/domain';
import { useGoals, useGoalSavedTotals, useGoalTotalDisplay } from '@/db/goals';
import type { CivilDate, Goal, GoalTotalDisplay } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { type GoalCardData, goalCard, type GoalsSectionPage } from '../model/goal-card';

/** Container for the Plan Goals section: the open Goals (every Book), today and the Goal total display. */
export function useGoalsSection(): GoalsSectionPage {
  const goals = useGoals();
  const today = useDeviceToday();
  const [display] = useGoalTotalDisplay();
  return { ...loadState([goals]), goals: goals.data ?? null, today, display };
}

/** A card's own read: its Saved total, turned into the card (no meter until it loads). */
export function useGoalCard(goal: Goal, today: CivilDate, display: GoalTotalDisplay): GoalCardData {
  const totals = useGoalSavedTotals(goal);
  const saved = totals.data?.saved ?? null;
  const card = useMemo(
    () => goalCard({ goal, saved, today, display }),
    [goal, saved, today, display],
  );
  return { ...loadState([totals]), card };
}
