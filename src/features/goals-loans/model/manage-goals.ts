import {
  type CurrencyCode,
  type Goal,
  type GoalId,
  goalReached,
  type MinorUnits,
  ratioOf,
  type TotalAmount,
} from '@/domain';
import type { RowActions } from '@/shared/lib/row-actions';

import type { ManageListData } from './manage-rows';

/** One Manage row: what the row, its status and its actions need of a Goal. */
export interface ManageGoalItem {
  readonly id: GoalId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly target: MinorUnits;
}

export const manageGoalItem = (goal: Goal): ManageGoalItem => ({
  id: goal.id,
  name: goal.name,
  currency: goal.currency,
  target: goal.targetAmount,
});

/** The status of a row: "<N>% of <target>", "Completed", or the target alone while Saved loads. */
export type GoalRowStatus =
  | { readonly kind: 'target' }
  | { readonly kind: 'completed' }
  | { readonly kind: 'percent'; readonly ratio: number };

/** `saved` is null while it loads; a share that cannot be told (too large) shows the target alone. */
export function goalRowStatus(
  goal: Pick<Goal, 'targetAmount'>,
  saved: TotalAmount | null,
): GoalRowStatus {
  if (saved === null) return { kind: 'target' };
  if (goalReached(goal, saved)) return { kind: 'completed' };
  const ratio = ratioOf({ amount: goal.targetAmount }, saved);
  return ratio === null ? { kind: 'target' } : { kind: 'percent', ratio };
}

/** What the Manage goals container hands its view. */
export type ManageGoalsPageData = ManageListData<GoalId, ManageGoalItem>;

/** The row actions: each runs at once and does nothing while another one is in flight. */
export type GoalRowActions = RowActions<ManageGoalItem>;
