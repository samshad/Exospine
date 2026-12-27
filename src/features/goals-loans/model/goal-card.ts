import type { LoadState } from '@/shared/lib/load-status';

import {
  type CivilDate,
  type CurrencyCode,
  type Goal,
  type GoalDeadline,
  type GoalId,
  type GoalPace,
  goalDeadline,
  goalPace,
  goalReached,
  goalRemaining,
  type GoalTotalDisplay,
  type MinorUnits,
  ratioOf,
  type TotalAmount,
} from '@/domain';

/** What a card shows once its Saved has loaded. */
export interface GoalCardStats {
  /** Whole percent of the Target saved (may pass 100; the meter holds it full); null when too large. */
  readonly ratio: number | null;
  readonly reached: boolean;
  /** The first amount of the line: what is saved or what is left, per the display. */
  readonly lead: TotalAmount;
  readonly display: GoalTotalDisplay;
  readonly deadline: GoalDeadline;
  readonly pace: GoalPace;
}

export interface GoalCardModel {
  readonly id: GoalId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly target: MinorUnits;
  /** Null until Saved has loaded: the card then draws its name and chips only. */
  readonly stats: GoalCardStats | null;
}

/** What a Goal's card and page show once its Saved has loaded. */
export function goalCardStats(input: {
  goal: Goal;
  saved: TotalAmount;
  today: CivilDate;
  display: GoalTotalDisplay;
}): GoalCardStats {
  const { goal, saved, today, display } = input;
  return {
    ratio: ratioOf({ amount: goal.targetAmount }, saved),
    reached: goalReached(goal, saved),
    lead: display === 'saved' ? saved : goalRemaining(goal, saved),
    display,
    deadline: goalDeadline(goal, saved, today),
    pace: goalPace(goal, saved, today),
  };
}

/** The card of one Goal; `saved` is null while it loads. */
export function goalCard(input: {
  goal: Goal;
  saved: TotalAmount | null;
  today: CivilDate;
  display: GoalTotalDisplay;
}): GoalCardModel {
  const { goal, saved } = input;
  const base = {
    id: goal.id,
    name: goal.name,
    currency: goal.currency,
    target: goal.targetAmount,
  };
  if (saved === null) return { ...base, stats: null };
  return { ...base, stats: goalCardStats({ ...input, saved }) };
}

/** What the section's view needs: the load state, the open Goals in Plan order, today and the display. */
export interface GoalsSectionPage extends LoadState {
  readonly goals: readonly Goal[] | null;
  readonly today: CivilDate;
  readonly display: GoalTotalDisplay;
}

/** What a card's view needs: its read state and the card. */
export interface GoalCardData extends LoadState {
  readonly card: GoalCardModel;
}
