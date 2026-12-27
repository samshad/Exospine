import type { Category, CategoryId } from '@/domain';
import { moveTo, orderedItems, sameOrder } from '@/shared/lib/reorder';
import { useState } from 'react';

/** The order of a main Category's Subcategories while the editor is open; saved with Save. */
export function useSubcategoryOrder(saved: readonly Category[]) {
  const [held, setHeld] = useState<readonly CategoryId[] | null>(null);
  const shown = orderedItems(saved, held);
  const ids = shown.map((category) => category.id);
  return {
    shown,
    dirty: !sameOrder(saved, shown),
    moveTo: (id: CategoryId, index: number) => {
      setHeld(moveTo(ids, id, index));
    },
  };
}
