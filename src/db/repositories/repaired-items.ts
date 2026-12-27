import { type RecentlyDeletedItem, repairedForRestore } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { listCategories } from './categories-repository';

/**
 * The items as they come back: a Subcategory under a parent that is now a Subcategory goes under
 * its top main, and a Category's limits take the mode their Budget has now.
 */
export async function repairedItems(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<RecentlyDeletedItem[]> {
  if (!items.some((item) => item.itemType === 'category')) return [...items];
  const categories = await listCategories(client);
  return Promise.all(
    items.map(async (item) => {
      const repaired = repairedForRestore(item, categories);
      const { payload } = repaired;
      if (payload.type !== 'category' || payload.limits.length === 0) return repaired;
      // Kept out of the main chunk.
      const { limitsBack } = await import('./category-limits-back');
      return { ...repaired, payload: await limitsBack(client, payload, categories) };
    }),
  );
}
