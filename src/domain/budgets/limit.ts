import type { CategoryId } from '../categories/category';
import type { MinorUnits } from '../money/money';
import type { BudgetId } from './budget';

/** One Category Limit inside a Budget (02 §2.7). Exactly one of `limitAmount` and `limitShare` is set. */
export interface BudgetLimit {
  readonly budgetId: BudgetId;
  readonly categoryId: CategoryId;
  readonly limitAmount: MinorUnits | null;
  /** Basis points: 100 is 1%; at most 100,000 (1000%). */
  readonly limitShare: number | null;
}
