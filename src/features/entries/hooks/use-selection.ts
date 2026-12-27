import { useSelectAllKeys, useAccounts, useSelectionRows } from '@/db';
import {
  useSelectionBar,
  useSelectionKeys,
} from '@/components/domain/selection/use-selection-keys';
import type { BookScope, EntryFilter, ListRow, Selection } from '@/domain';

/**
 * Container for the Entries list selection. The selection clears when the Book scope changes (D6);
 * the page clears it on every filter, search and Sort change.
 */
export function useSelection(
  rows: readonly ListRow[],
  filter: EntryFilter,
  scope: BookScope,
  /** Runs before Select all reads its keys, such as to settle a pending search. */
  beforeSelectAll?: () => void,
): Selection {
  const readAll = useSelectAllKeys();
  const core = useSelectionKeys(rows, {
    resetKey: JSON.stringify(scope),
    readAllKeys: () => readAll(filter, scope),
    beforeSelectAll,
  });
  const bar = useSelectionBar(
    core.keys,
    useSelectionRows(core.keys).data,
    useAccounts().data ?? [],
  );
  return { ...core, bar };
}
