import type { Entry } from '../entries/entry';
import { budgetLinkProblems } from '../entries/entry-validation';
import { EXCLUDED_BUDGETS_MAX } from '../entries/excluded-budgets-cap';
import { goalLinkFits } from '../goals/goal-link';
import type { CurrencyCode } from '../money/currency-code';
import { CSV_LINK_COLUMNS } from './csv-columns';
import type { ImportBudget, ImportGoal } from './csv-import-types';
import type { ParsedImportRow } from './csv-parse-row';

/** A row's Goal and Budget links after the Entry's currency is known: kept when the Goal or Budget exists and shares it (the Entry validation link rule), otherwise dropped and named. */
export function keptBudgetLinks(
  row: ParsedImportRow,
  kind: Entry['kind'],
  currency: CurrencyCode,
  budgets: readonly ImportBudget[],
  goals: readonly ImportGoal[],
): {
  goalId: string | null;
  manualBudgetId: string | null;
  excludedBudgetIds: string[];
  dropped: string[];
} {
  const dropped: string[] = [];
  let goalId: string | null = null;
  if (row.goalId !== null) {
    const goal = goals.find((g) => g.id === row.goalId);
    if (goal !== undefined && goalLinkFits(kind, currency, goal)) {
      goalId = row.goalId;
    } else {
      dropped.push('goal_id');
    }
  }
  let manualBudgetId: string | null = null;
  if (row.budgetId !== null) {
    if (kind === 'standard' && budgetLinkProblems(row.budgetId, currency, budgets).length === 0) {
      manualBudgetId = row.budgetId;
    } else {
      dropped.push('budget_id');
    }
  }
  let excludedBudgetIds: string[] = [];
  if (row.excludedBudgetIds.length > 0) {
    const known = new Set(budgets.filter((b) => b.kind === 'automatic').map((b) => b.id));
    const kept = kind === 'standard' ? row.excludedBudgetIds.filter((id) => known.has(id)) : [];
    excludedBudgetIds = [...new Set(kept)].slice(0, EXCLUDED_BUDGETS_MAX);
    if (excludedBudgetIds.length < new Set(row.excludedBudgetIds).size) {
      dropped.push('excluded_budget_ids');
    }
  }
  return { goalId, manualBudgetId, excludedBudgetIds, dropped };
}

/** The plan notes plus one "Dropped unsupported links" line naming every link that a saved row lost. */
export function withDroppedLinksNote(
  baseNotes: readonly string[],
  dropped: ReadonlySet<string>,
): string[] {
  const ordered = CSV_LINK_COLUMNS.filter((n) => dropped.has(n));
  return ordered.length === 0
    ? [...baseNotes]
    : [...baseNotes, `Dropped unsupported links: ${ordered.join(', ')}`];
}
