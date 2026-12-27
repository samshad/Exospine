import type { BudgetTotalDisplay, GoalTotalDisplay } from '@/domain';

export const PLAN_CARD_CAPTION = 'Saved on this device only';
export const BUDGET_TOTAL_SWITCH_LABEL = 'Show total spent on Budgets';
export const BUDGET_TOTAL_SWITCH_CAPTION = 'Show total spent instead of remaining amount.';
export const GOAL_TOTAL_SWITCH_LABEL = 'Show total saved on Goals';
export const GOAL_TOTAL_SWITCH_CAPTION = 'Show total saved instead of remaining target.';

/** The switch is on when Budgets show what was spent. */
export function isSpentDisplay(display: BudgetTotalDisplay): boolean {
  return display === 'spent';
}

/** The display a switch position stands for. */
export function displayForSwitch(checked: boolean): BudgetTotalDisplay {
  return checked ? 'spent' : 'remaining';
}

/** The Goal display a switch position stands for. */
export function goalDisplayForSwitch(checked: boolean): GoalTotalDisplay {
  return checked ? 'saved' : 'remaining';
}
