import type { BudgetId, ProgressStatus } from '@/domain';

/** The one home of the Budget texts (plan §6); every Budget screen imports from here. */
export const EDIT_BUDGETS_TEXT = 'Edit budgets';
export const NEW_BUDGET_TEXT = 'New budget';
export const EDIT_BUDGET_TEXT = 'Edit budget';
export const NO_BUDGETS_TEXT = 'No budgets yet';
export const NO_BUDGETS_HINT = 'Create a budget to track spending or income over time.';
export const PAST_BUDGETS_TEXT = 'Past budgets';
export const ARCHIVED_BUDGETS_TEXT = 'Archived budgets';
/** Under Ends when One-time dates has no end date. */
export const END_DATE_REQUIRED_TEXT = 'Choose an end date.';
export const LOAD_FAILED_BUDGETS_TEXT = 'Could not load your budgets.';

/** The status badge (plan §9 item 2, §10 item 12). */
export const STATUS_TEXT: Record<ProgressStatus, string> = {
  'on-track': 'On track',
  over: 'Over',
  reached: 'Reached',
};

/** The words between the two amounts of a row: "CA$120.00 left of CA$600.00" (plan §10 item 7); "over" and "above" replace "left of" once Remaining is below zero (plan §6). */
export const AMOUNT_WORD = {
  remaining: 'left of',
  spent: 'spent of',
  over: 'over',
  above: 'above',
} as const;

/** The Budget detail address. */
export const budgetPath = (id: BudgetId): string => `/plan/budgets/${id}`;

/** The Budget editor address for a saved Budget. */
export const budgetEditPath = (id: BudgetId): string => `${budgetPath(id)}/edit`;

/** The Budget's Category limits address. */
export const budgetLimitsPath = (id: BudgetId): string => `${budgetPath(id)}/limits`;

/** The Category limits link and button texts (plan §6). */
export const LIMITS_TITLE = 'Category limits';
export const limitsButtonText = (count: number): string => `Category Limits (${String(count)})`;

/** The Budget's History address. */
export const budgetHistoryPath = (id: BudgetId): string => `${budgetPath(id)}/history`;

/** The Overview Budgets card: its link to Plan and its three empty texts (stories 37, 44 to 46). */
export const OPEN_PLAN_TEXT = 'Open Plan →';
export const NO_BUDGETS_CARD_TEXT = 'No budgets yet. Make one in Plan.';
export const ENDED_BUDGETS_CARD_TEXT = 'Your pinned budgets have ended. Pin one in Plan.';
