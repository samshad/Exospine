import { type BudgetId, parseBudgetId } from '@/domain';
import { newId } from '@/shared/lib/new-id';

/** A new Budget id. It throws if the id maker ever gives one that is not a Budget id, so no row goes without an id. */
export function newBudgetId(): BudgetId {
  const id = parseBudgetId(newId());
  if (!id.ok) throw new Error('newId gave an id that is not a Budget id');
  return id.value;
}
