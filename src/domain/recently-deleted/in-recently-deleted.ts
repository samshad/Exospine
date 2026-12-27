import type { RecentlyDeletedItem } from './item';

/**
 * Whether the record `id` of this type sits in Recently Deleted. A Subcategory deleted with its
 * main Category sits inside that Category's item (its `categoryIds`).
 */
export function inRecentlyDeleted(
  bin: readonly RecentlyDeletedItem[],
  type: RecentlyDeletedItem['itemType'],
  id: string,
): boolean {
  return bin.some(
    (item) =>
      item.itemType === type &&
      (item.itemId === id || (type === 'category' && item.categoryIds.includes(id))),
  );
}
