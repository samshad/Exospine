import type { EntryFilter } from '@/domain';

/** The one Budget the list is filtered to; null with none, several, or "No budget" on. */
export function filteredBudgetId(filter: Pick<EntryFilter, 'budgetIds' | 'noBudget'>) {
  const [only] = filter.budgetIds;
  return filter.budgetIds.length === 1 && !filter.noBudget ? (only ?? null) : null;
}
