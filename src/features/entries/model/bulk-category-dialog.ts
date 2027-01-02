import type { Category, CategoryHelp, CategoryKind } from '@/domain';

import type { CategoryPick } from './bulk-category';

/** What the bulk Category dialog needs: counts, choices and the handlers (View model). */
export interface BulkCategoryDialogData {
  /** N of "Change category · N of M": eligible rows. */
  eligible: number;
  /** M: selected rows, a Transfer once (D15). */
  selected: number;
  /** The Kind of the first eligible row (D5). */
  initialKind: CategoryKind;
  categories: readonly Category[];
  help: CategoryHelp;
  /** How many eligible rows would become Refunds under this Kind. */
  refundsFor: (kind: CategoryKind) => number;
  saving: boolean;
  onChange: (pick: CategoryPick) => void;
  onCancel: () => void;
}
