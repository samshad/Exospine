import type { LoadStatus } from '@/shared/lib/load-status';
import type { Category, CategoryId } from '@/domain';

import type { CategoryList } from './category-list';

/** Reorder mode: the main Categories of each Kind in the order being held. */
export interface CategoryReorderData {
  readonly active: boolean;
  readonly saving: boolean;
  readonly expense: readonly Category[];
  readonly income: readonly Category[];
  readonly shouldBlock: () => boolean;
  readonly start: () => void;
  readonly cancel: () => void;
  readonly done: () => void;
  readonly moveTo: (id: CategoryId, index: number) => void;
}

export interface ManageCategoriesData {
  readonly status: LoadStatus;
  readonly retry: () => void;
  readonly list: CategoryList;
  /** The main Categories of a long list whose Subcategories were opened. */
  readonly opened: ReadonlySet<CategoryId>;
  readonly open: (id: CategoryId) => void;
  readonly reorder: CategoryReorderData;
}
