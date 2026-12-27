import { useFormatting } from '@/components/domain';
import {
  type ReportNarrowing,
  useAccounts,
  useBooks,
  useBreakdownGroups,
  useCategories,
  useMainCurrency,
} from '@/db';
import {
  type BreakdownBlock,
  breakdownBlocks,
  type BreakdownRowKey,
  effectiveBreakdown,
  type EntryFilter,
  encodeBreakdownCsv,
  mainCurrencyFirst,
  type ReportViewSettings,
} from '@/domain';
import type { RefetchableQuery } from '@/shared/lib/load-status';

import { breakdownLabel, type BreakdownNames, isDeletedRow } from '../model/breakdown-view';

export interface BreakdownRead {
  /** Every read the rows and their names need, for the screen's one status. */
  readonly reads: readonly RefetchableQuery[];
  readonly blocks: readonly BreakdownBlock[];
  readonly label: (key: BreakdownRowKey) => string;
  /** The file's text; null when there is no row to write. */
  readonly csvRows: string | null;
  /** Read and loaded, and nothing matched. */
  readonly empty: boolean;
}

/**
 * Breakdown's read: the groups (only while Breakdown is shown), the blocks they make (one per
 * currency, rows sorted as D39), the one name function the screen and the file share, and the file.
 */
export function useBreakdown(
  entryFilter: EntryFilter,
  narrowing: ReportNarrowing,
  enabled: boolean,
  view: ReportViewSettings,
  taxOn: boolean,
): BreakdownRead {
  const groups = useBreakdownGroups(entryFilter, narrowing, enabled);
  const accounts = useAccounts();
  const books = useBooks();
  const categories = useCategories();
  const main = useMainCurrency();
  const { marks, findCurrency } = useFormatting();
  const keys = effectiveBreakdown(view, taxOn);
  const categoryList = categories.data ?? [];
  const names: BreakdownNames = {
    categories: categoryList,
    accounts: accounts.data ?? [],
    books: books.data ?? [],
    marks,
    groupBy: keys.groupBy,
  };
  const label = (key: BreakdownRowKey): string => breakdownLabel(key, names);
  const blocks = breakdownBlocks(
    groups.data ?? [],
    { ...keys, label, deleted: (key) => isDeletedRow(key, names) },
    categoryList,
  );
  const hasRows = blocks.some((block) => block.rows.length > 0);
  return {
    reads: [groups, accounts, books, categories, main],
    // Only the screen puts the Main Currency first; the CSV file keeps its own order.
    blocks: mainCurrencyFirst(blocks, main.data),
    label,
    csvRows: hasRows
      ? encodeBreakdownCsv(blocks, { keys, labels: label, taxOn, info: findCurrency })
      : null,
    empty: groups.data !== undefined && !hasRows,
  };
}
