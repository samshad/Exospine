import {
  type Account,
  type BulkAction,
  type BulkPlan,
  type Category,
  type CategoryKind,
  type Entry,
  planBulk,
} from '@/domain';

/** What the bulk plans need of a selected row (a db `SelectionRow` fits). */
export interface BulkRow {
  readonly entry: Entry;
}

/** The rows an action writes and what it skips (closed, Transfers, corrections). */
export function planRows(
  action: BulkAction,
  rows: readonly BulkRow[],
  accounts: readonly Account[],
  categories: readonly Category[] = [],
  pickedKind: CategoryKind | null = null,
): BulkPlan {
  return planBulk(
    action,
    rows.map((row) => row.entry),
    { accounts, categories, pickedKind },
  );
}
