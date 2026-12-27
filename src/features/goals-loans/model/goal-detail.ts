import {
  type CivilDate,
  type Goal,
  type GoalTotalDisplay,
  type TotalAmount,
  goalRemaining,
} from '@/domain';
import { REMAINING_TEXT } from '@/shared/lib/common-texts';

import { type GoalCardStats, goalCardStats } from './goal-card';
import { LEFT_LABEL, SAVED_LABEL, TARGET_LABEL } from './goal-text';

export interface GoalHeroModel {
  readonly label: string;
  readonly lead: TotalAmount;
  /** What a tap on the headline switches to (written to `goalTotalDisplay`). */
  readonly toggleTo: GoalTotalDisplay;
}

export interface GoalMetric {
  readonly key: 'saved' | 'left' | 'target';
  readonly label: string;
  readonly value: TotalAmount;
}

/** Everything the hero shows once Saved has loaded. */
export interface GoalDetailBody {
  readonly stats: GoalCardStats;
  readonly hero: GoalHeroModel;
  readonly metrics: readonly GoalMetric[];
}

/** The hero, meter facts and metric row of a Goal (stories 24, 25); the stats are the card's. */
export function goalDetailBody(input: {
  goal: Goal;
  saved: TotalAmount;
  today: CivilDate;
  display: GoalTotalDisplay;
}): GoalDetailBody {
  const { goal, saved, display } = input;
  const stats = goalCardStats(input);
  const showSaved = display === 'saved';
  return {
    stats,
    hero: {
      label: showSaved ? SAVED_LABEL : REMAINING_TEXT,
      lead: stats.lead,
      toggleTo: showSaved ? 'remaining' : 'saved',
    },
    metrics: [
      { key: 'saved', label: SAVED_LABEL, value: saved },
      { key: 'left', label: LEFT_LABEL, value: goalRemaining(goal, saved) },
      { key: 'target', label: TARGET_LABEL, value: goal.targetAmount },
    ],
  };
}

/** Router state that opens the Recurring contribution dialog over the Goal page (B25, L12). */
export const OPEN_CONTRIBUTION_STATE = { recurringContribution: true } as const;

/** True when the location state asks for the Recurring contribution dialog. */
export function wantsContribution(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'recurringContribution' in state &&
    state.recurringContribution === true
  );
}
