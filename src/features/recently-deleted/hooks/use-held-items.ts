import { heldBack } from '@/components/domain/held-entries';
import { useSaveState } from '@/db';
import { type RecentlyDeletedItem, transferHalvesOf } from '@/domain';

/** The Entries that a Restore of `items` brings back. */
export const entriesOfItems = (items: readonly RecentlyDeletedItem[]) =>
  items.flatMap((item) =>
    item.payload.type === 'entry' ? [item.payload.entry] : transferHalvesOf(item),
  );

/** `heldBack` for Recently Deleted items and their Entries; ask it at the press. */
export function useHeldItems() {
  const save = useSaveState();
  return (items: readonly RecentlyDeletedItem[]) =>
    heldBack(
      entriesOfItems(items),
      save,
      items.map((item) => item.id),
    );
}
