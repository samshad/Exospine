import { type Budget, type BudgetId, type BudgetTotalDisplay, countedLabel } from '@/domain';
import { ALL_CATEGORIES_TEXT } from '@/shared/lib/common-texts';
import type { LoadState } from '@/shared/lib/load-status';
import { orderedItems } from '@/shared/lib/reorder';
import type { RowActions } from '@/shared/lib/row-actions';

import { pickedCategories, scopeModeOf } from './budget-scope';
import type { PlanBudgetRow } from './plan-budgets';

/** "Manual budget", "All categories", or how many categories an Automatic Budget counts or leaves out (§10 item 5). */
export function scopeText(budget: Budget): string {
  if (budget.kind === 'manual') return 'Manual budget';
  const mode = scopeModeOf(budget);
  if (mode === 'all') return ALL_CATEGORIES_TEXT;
  const count = countedLabel(pickedCategories(budget).length, {
    singular: 'category',
    plural: 'categories',
  });
  return mode === 'except' ? `All except ${count}` : count;
}

/** One Manage row: the Plan row (meter and amounts, when its totals loaded) plus the scope text. */
export interface ManageBudgetItem {
  readonly id: BudgetId;
  readonly name: string;
  readonly scope: string;
  readonly row: PlanBudgetRow;
}

export interface ManageBudgetsModel {
  /** No Budget exists at all. */
  readonly isEmpty: boolean;
  /** A search is typed and nothing matches, in either section. */
  readonly noMatch: boolean;
  readonly active: readonly ManageBudgetItem[];
  readonly archived: readonly ManageBudgetItem[];
}

export interface ManageBudgetsInput {
  readonly budgets: readonly Budget[];
  /** The order the user dragged to and has not seen saved yet. */
  readonly held: readonly BudgetId[] | null;
  readonly search: string;
  /** Whether a name holds the typed search (`matchesSearch`, curried by the container). */
  readonly matches: (name: string) => boolean;
  readonly rows: ReadonlyMap<BudgetId, PlanBudgetRow>;
}

/** The active Budgets in the held or saved order, the archived ones after, both filtered by name. */
export function manageBudgets(input: ManageBudgetsInput): ManageBudgetsModel {
  const { budgets, held, search, matches, rows } = input;
  const item = (budget: Budget): ManageBudgetItem[] => {
    const row = rows.get(budget.id);
    return row === undefined || !matches(budget.name)
      ? []
      : [{ id: budget.id, name: budget.name, scope: scopeText(budget), row }];
  };
  const active = orderedItems(
    budgets.filter((budget) => !budget.isArchived),
    held,
  ).flatMap(item);
  const archived = budgets.filter((budget) => budget.isArchived).flatMap(item);
  return {
    isEmpty: budgets.length === 0,
    noMatch: search.trim() !== '' && active.length === 0 && archived.length === 0,
    active,
    archived,
  };
}

/** What the page's container hands its view. */
export interface ManageBudgetsPageData extends LoadState {
  readonly model: ManageBudgetsModel | null;
  readonly search: string;
  readonly onSearch: (search: string) => void;
  readonly display: BudgetTotalDisplay;
  readonly onDisplay: (display: BudgetTotalDisplay) => void;
  /** Drops the row `id` onto the place of the shown row at `index`; saved at once. */
  readonly onMoveTo: (id: BudgetId, index: number) => void;
}

/** The row actions: each runs at once and does nothing while another one is in flight. */
export type BudgetRowActions = RowActions<ManageBudgetItem>;
