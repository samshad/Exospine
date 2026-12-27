import { periodIndexOf } from './period';
import type { Budget } from './budget';
import { budgetCounts, mayBeInBudget, sideOfFacts, type EntryFacts } from './counting';

/** The Budget link fields of an Entry that is kept. */
export interface KeptLinks {
  readonly manualBudgetId: string | null;
  readonly excludedBudgetIds: readonly string[];
  /** True when a Manual link was dropped (story 65). */
  readonly removed: boolean;
}

/** The Budget is Manual, Currency, Side and Book match, and the Entry's kind may be in one (a link needs all of these). */
export function budgetFitsEntry({ entry, categoryKind }: EntryFacts, budget: Budget): boolean {
  return (
    budget.kind === 'manual' &&
    mayBeInBudget(entry.kind) &&
    entry.currency === budget.currency &&
    entry.bookId === budget.bookId &&
    sideOfFacts(entry, categoryKind) === budget.side
  );
}

/** The Manual Budgets an Entry can be put on: not archived, and fitting it. */
export function fittingManualBudgets(facts: EntryFacts, budgets: readonly Budget[]): Budget[] {
  return budgets.filter((b) => !b.isArchived && budgetFitsEntry(facts, b));
}

/**
 * The non-archived Automatic Budgets an Entry would count in, paid or waiting (archived Budgets are
 * hidden, 02 §4.6.10). Its own exclusion is ignored, so a Budget it excludes stays listed and can be
 * un-excluded.
 */
export function automaticBudgetsFor(
  { entry, categoryKind }: EntryFacts,
  budgets: readonly Budget[],
): Budget[] {
  const options = { ignoreExclusion: true };
  return budgets.filter(
    (b) =>
      b.kind === 'automatic' &&
      !b.isArchived &&
      periodIndexOf(b, entry.occurredOn) !== null &&
      (budgetCounts(b, entry, categoryKind, 'realized', options) ||
        budgetCounts(b, entry, categoryKind, 'scheduled', options)),
  );
}

/** Drops the Manual link when its Budget is gone or no longer fits; exclusions stay. */
export function dropUnfitLinks(facts: EntryFacts, budgets: readonly Budget[]): KeptLinks {
  const { manualBudgetId, excludedBudgetIds } = facts.entry;
  const linked = manualBudgetId === null ? null : budgets.find((b) => b.id === manualBudgetId);
  const keep = linked !== undefined && linked !== null && budgetFitsEntry(facts, linked);
  return {
    manualBudgetId: keep ? manualBudgetId : null,
    excludedBudgetIds,
    removed: manualBudgetId !== null && !keep,
  };
}
