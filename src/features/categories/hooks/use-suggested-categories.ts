import { useAddSuggestedCategories, useBooks, useCategories } from '@/db';
import { type CategoryId, hasActiveBusinessBook } from '@/domain';
import { suggestions } from '@/domain/categories/ready-made/suggestions';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { loadState } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  byKind,
  hasNothingToTick,
  NO_TICKS,
  pickedFrom,
  type SuggestedData,
  type SuggestedTicks,
  toggleCategory,
  toggleSub,
} from '../model/suggested-form';
import { ADD_FAILED_TEXT, addedText, addText } from '../model/suggested-texts';

/** Container for Suggested categories: what is missing, the ticks and the Add. */
export function useSuggestedCategories(): SuggestedData {
  const categories = useCategories();
  const books = useBooks();
  const load = loadState([categories, books]);
  const ready = load.status === 'ready';
  const hasBusinessBook = hasActiveBusinessBook(books.data ?? []);
  const items = useMemo(
    () => (ready ? suggestions(categories.data ?? [], { hasBusinessBook }) : []),
    [ready, categories.data, hasBusinessBook],
  );

  const write = useAddSuggestedCategories();
  const once = useWriteOnce();
  const save = useKeptSave();
  const [ticks, setTicks] = useState<SuggestedTicks>(NO_TICKS);
  const [added, setAdded] = useState(false);
  const picked = pickedFrom(items, ticks);
  const count = picked.categoryIds.length + picked.subcategoryIds.length;
  const shown = new Set([...picked.categoryIds, ...picked.subcategoryIds]);

  const saved = () => {
    setTicks(NO_TICKS);
    setAdded(true);
  };

  const add = () => {
    const input = {
      actionId: newId(),
      hasBusinessBook,
      ...picked,
      customSubIds: Object.fromEntries(
        picked.subcategoryIds.map((id) => [id, newId() as CategoryId]),
      ),
    };
    void once(() =>
      write.mutateAsync(input).then(
        (result) => {
          saved();
          toast.success(addedText(result.categoryIds.length, result.subcategoryIds.length));
        },
        (error: unknown) => {
          if (error instanceof UncheckedSaveError) {
            toast.error(PAGE_UNCHECKED_TEXT);
            return;
          }
          save.keep(error, saved);
          toastIfNotKept(error, ADD_FAILED_TEXT);
        },
      ),
    );
  };

  return {
    ...load,
    ...byKind(items),
    nothingLeft: ready && hasNothingToTick(items),
    ticks: shown,
    toggleCategory: (item) => {
      setTicks(toggleCategory(shown, item));
    },
    toggleSub: (item, subId) => {
      setTicks(toggleSub(shown, item, subId));
    },
    addLabel: addText(picked.categoryIds.length, picked.subcategoryIds.length),
    addOff: !ready || count === 0 || write.isPending || save.kept,
    add,
    added,
  };
}
