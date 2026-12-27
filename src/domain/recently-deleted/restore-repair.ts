import type { Category } from '../categories/category';
import type { RecentlyDeletedItem } from './item';

/** The top main Category above `category`, or null for a main Category or a broken chain. */
function topMain(category: Category, categories: readonly Category[]): Category | null {
  let current = category;
  for (let hops = 0; current.parentId !== null && hops <= categories.length; hops++) {
    const { parentId } = current;
    const next = categories.find((c) => c.id === parentId);
    if (next === undefined) return null;
    current = next;
  }
  return current.parentId === null && current !== category ? current : null;
}

/**
 * The item as it should come back (02 §4.5.7 item 7: every Subcategory sits directly under its top
 * main and takes its Kind). A deleted Subcategory whose stored parent is now itself a Subcategory
 * returns under that parent's top main; every Saved Title in the item names the new pair. A
 * Subcategory under a main takes that main's current Kind (#103). Any
 * other item is returned as it is. Checks then run on the repaired item, as for any restore.
 */
export function repairedForRestore(
  item: RecentlyDeletedItem,
  categories: readonly Category[],
): RecentlyDeletedItem {
  const { payload } = item;
  if (payload.type !== 'category' || payload.category.parentId === null) return item;
  const { parentId } = payload.category;
  const parent = categories.find((c) => c.id === parentId);
  if (parent === undefined) return item;
  if (parent.parentId === null) {
    if (payload.category.kind === parent.kind) return item;
    return {
      ...item,
      payload: { ...payload, category: { ...payload.category, kind: parent.kind } },
    };
  }
  const top = topMain(parent, categories);
  if (top === null) return item;
  const category = { ...payload.category, parentId: top.id, kind: top.kind };
  const savedTitles = payload.savedTitles.map((saved) => ({
    ...saved,
    categoryId: top.id,
    subcategoryId: category.id,
  }));
  return { ...item, payload: { ...payload, category, savedTitles } };
}
