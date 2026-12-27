/**
 * The Budgets sub-barrel: every db export of the Budgets area. `src/db/index.ts` re-exports it with
 * one line. Only budget screens import it, so Budget db code stays out of the main chunk.
 */
export { budgetKeys } from './hooks/query-keys/budgets';
export {
  type ConvertAllLimitsInput,
  type RemoveLimitInput,
  useConvertAllLimits,
  useRemoveLimit,
  useUpsertLimit,
} from './hooks/use-budget-limit-writes';
export { useBudget, useBudgetLimits, useBudgets } from './hooks/use-budgets';
export {
  type LateBudget,
  type ReorderBudgetsInput,
  type DeleteBudgetInput,
  type DeleteBudgetResult,
  type UndoDeleteBudgetInput,
  useArchiveBudget,
  useCreateBudget,
  useDeleteBudget,
  useReorderBudgets,
  useUnarchiveBudget,
  useUndoDeleteBudget,
  useUpdateBudget,
} from './hooks/use-budget-writes';
export type { BudgetWithLimits, GoneChoice } from './repositories/budgets-repository';
export { useBudgetTotals, useBudgetTotalsList } from './hooks/use-budget-totals';
export {
  type DayTotalsRequest,
  useBudgetCategoryTotals,
  useBudgetDayTotals,
} from './hooks/use-budget-charts';
export { useCountedEntries } from './hooks/use-counted-entries';
export { useBudgetTotalDisplay } from './hooks/use-budget-total-display';
export { useBudgetViewPrefs, useWatchedCategories } from './hooks/use-budget-view-prefs';
