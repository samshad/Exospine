import type { Budget, BudgetLimit, Category, CategoryId, LimitMode } from '@/domain';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadState } from '@/shared/lib/load-status';

import type { LimitsPageModel } from './category-limits-rows';

/** The Category whose limit the dialog edits. */
export interface LimitEditing {
  readonly category: Category;
  readonly limit: BudgetLimit | undefined;
  /** What the field starts with. */
  readonly draft: string;
}

export interface CategoryLimitsData extends LoadState {
  /** `null` while loading, or when the Budget is gone. */
  readonly budget: Budget | null;
  readonly gone: boolean;
  readonly model: LimitsPageModel | null;
  /** All of them, archived ones too. */
  readonly categories: readonly Category[];
  /** The Subcategories with spending in the current period. */
  readonly spent: ReadonlySet<CategoryId>;
  /** Limits removed since the page opened: their rows stay until it is left. */
  readonly removed: ReadonlySet<CategoryId>;
  readonly mode: LimitMode;
  readonly converting: boolean;
  readonly expanded: ReadonlySet<CategoryId>;
  readonly editing: LimitEditing | null;
  /** A limit write is running: the dialog cannot be saved or closed meanwhile. */
  readonly saving: boolean;
  /** A change of the Budget is not surely settled: Save and Remove limit are off. */
  readonly held: boolean;
  /** For the line that says why they are off. */
  readonly heldLine: KeptState;
  /** They stay off because the Budget could not be read again: the dialog says so. */
  readonly readFailed: boolean;
  readonly onMode: (mode: LimitMode) => void;
  readonly onToggle: (id: CategoryId) => void;
  readonly onEdit: (id: CategoryId) => void;
  readonly onCancel: () => void;
  readonly onSave: (text: string) => void;
  readonly onRemove: () => void;
  /** The error text for typed text, or null when it can be saved. */
  readonly check: (text: string) => string | null;
}
