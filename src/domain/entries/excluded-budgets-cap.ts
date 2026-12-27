/** The most Excluded Budgets one Entry carries (02 §5.5, story 94): Save, CSV import and Remove from Budget all read it. */
export const EXCLUDED_BUDGETS_MAX = 100;

/** Whether an Entry with these Excluded Budgets can exclude one more. */
export function canExcludeMore(excludedBudgetIds: readonly string[]): boolean {
  return excludedBudgetIds.length < EXCLUDED_BUDGETS_MAX;
}
