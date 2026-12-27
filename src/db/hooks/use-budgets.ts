import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { Budget, BudgetId, BudgetLimit } from '@/domain';

import {
  type BudgetWithLimits,
  getBudget,
  listBudgetLimits,
  listBudgets,
} from '../repositories/budgets-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** One Budget with its limits; `null` data means it is gone. */
export function useBudget(id: BudgetId): UseQueryResult<BudgetWithLimits | null> {
  const database = useDatabase();
  return useQuery({
    queryKey: queryKeys.budget(id),
    queryFn: () => getBudget(database.client, id),
  });
}

/** Every Budget in Plan order, archived ones included. */
export function useBudgets(): UseQueryResult<Budget[]> {
  const database = useDatabase();
  return useQuery({
    queryKey: queryKeys.budgets,
    queryFn: () => listBudgets(database.client),
    staleTime: 0,
  });
}

/** Every Category Limit of every Budget (Kind-switch impact reads them across Budgets). */
export function useBudgetLimits(): UseQueryResult<BudgetLimit[]> {
  const database = useDatabase();
  return useQuery({
    queryKey: queryKeys.budgetLimits,
    queryFn: () => listBudgetLimits(database.client),
    staleTime: 0,
  });
}
