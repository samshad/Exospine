import { buildDeleteBundle, type Entry, type RecentlyDeletedItem, type UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { updateBinItemStatement } from './recently-deleted-statements';

/** A binned Goal item with `entries` as its Entries; its Account, Category and Book lists follow. */
export function goalItemEntriesStatement(
  item: RecentlyDeletedItem,
  entries: readonly Entry[],
  now: UtcMillis,
): Statement[] {
  if (item.payload.type !== 'goal') return [];
  const payload = { ...item.payload, entries };
  const [shape] = buildDeleteBundle([payload], now, item.groupId).items;
  return [
    updateBinItemStatement(
      {
        ...item,
        payload,
        accountIds: shape?.accountIds ?? item.accountIds,
        categoryIds: shape?.categoryIds ?? item.categoryIds,
        bookIds: shape?.bookIds ?? item.bookIds,
      },
      now,
    ),
  ];
}
