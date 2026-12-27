import type { Entry } from '../entries/entry';
import { canExcludeMore } from '../entries/excluded-budgets-cap';

export interface RemoveFromBudgetPlan {
  /** Linked by hand to this Budget: the Manual link is cleared. */
  readonly clearLink: readonly Entry[];
  /** Counted automatically: this Budget joins their Excluded Budgets. */
  readonly exclude: readonly Entry[];
  /** Entries already at the Excluded Budgets cap, left as they are (ADR 0019 skip and count). */
  readonly atCap: number;
}

/**
 * What "Remove from this budget" does to each selected Entry (story 94, ADR 0019): a Manual link is
 * cleared; an Automatic one adds the Budget to the Entry's Excluded Budgets, up to the cap; an Entry
 * at the cap is counted, not written. An Entry that already excludes the Budget needs nothing.
 */
export function planRemoveFromBudget(
  rows: readonly Entry[],
  budgetId: string,
): RemoveFromBudgetPlan {
  const clearLink: Entry[] = [];
  const exclude: Entry[] = [];
  let atCap = 0;
  for (const row of rows) {
    if (row.manualBudgetId === budgetId) clearLink.push(row);
    else if (row.excludedBudgetIds.includes(budgetId)) continue;
    else if (canExcludeMore(row.excludedBudgetIds)) exclude.push(row);
    else atCap += 1;
  }
  return { clearLink, exclude, atCap };
}
