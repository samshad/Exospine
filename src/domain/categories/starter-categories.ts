import type { CategoryKind } from '../entries/entry-facts';
import type { CategoryId } from './category';

export interface StarterCategory {
  readonly id: CategoryId;
  readonly name: string;
  readonly kind: CategoryKind;
  readonly sortOrder: number;
}

function starter(id: string, name: string, kind: CategoryKind, sortOrder: number): StarterCategory {
  return { id: id as CategoryId, name, kind, sortOrder };
}

/**
 * The first form of the Starter Categories (ADR 0010), as Devices set up before the full list have
 * them; `sortOrder` counts from 0 within each kind.
 */
export const STARTER_CATEGORIES: readonly StarterCategory[] = [
  starter('cat-groceries', 'Groceries', 'expense', 0),
  starter('cat-dining-out', 'Dining Out', 'expense', 1),
  starter('cat-transport', 'Transport', 'expense', 2),
  starter('cat-housing', 'Housing', 'expense', 3),
  starter('cat-utilities', 'Utilities', 'expense', 4),
  starter('cat-health', 'Health', 'expense', 5),
  starter('cat-shopping', 'Shopping', 'expense', 6),
  starter('cat-entertainment', 'Entertainment', 'expense', 7),
  starter('cat-other-expense', 'Other Expense', 'expense', 8),
  starter('cat-salary', 'Salary', 'income', 0),
  starter('cat-business-income', 'Business Income', 'income', 1),
  starter('cat-other-income', 'Other Income', 'income', 2),
];
