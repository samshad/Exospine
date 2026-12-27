// What a Category with limits needs to come back (#700). Loaded only when there are limits.
import { type BudgetId, type BudgetLimit, type Category, limitsInMode } from '@/domain';
import type { ItemPayload } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { limitsUnchangedSinceNow } from './budget-limit-writes';
import { getBudget } from './budgets-repository';
import { type SqlFragment, wherePart } from './sql-fragment';

type CategoryPayload = Extract<ItemPayload, { type: 'category' }>;

const budgetsOf = (limits: readonly BudgetLimit[]): BudgetId[] => [
  ...new Set(limits.map((limit) => limit.budgetId)),
];

/** The live limits of these limits' Budgets are as read now: a limit's write changes no Budget row. */
export async function limitsAsRead(
  client: ReadClient,
  limits: readonly BudgetLimit[],
): Promise<SqlFragment> {
  const unchanged = budgetsOf(limits).map((id) => limitsUnchangedSinceNow(client, id));
  return wherePart({ sql: '1', params: [] }, ...(await Promise.all(unchanged)));
}

/**
 * The payload with each limit in the form its Budget has now. The limits of a Budget that is not
 * there stay as they are: the insert leaves them out.
 */
export async function limitsBack(
  client: ReadClient,
  payload: CategoryPayload,
  categories: readonly Category[],
): Promise<CategoryPayload> {
  const known = [...categories, payload.category, ...payload.subcategories];
  const limits = await Promise.all(
    budgetsOf(payload.limits).map(async (id) => {
      const back = payload.limits.filter((limit) => limit.budgetId === id);
      const stored = await getBudget(client, id);
      return stored === null ? back : limitsInMode(stored.budget, back, stored.limits, known);
    }),
  );
  return { ...payload, limits: limits.flat() };
}
