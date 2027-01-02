import { onBackupRestored } from '@/db';
import type { CategoryId } from '@/domain';
import { useCallback } from 'react';
import { create } from 'zustand';

/** Owner: the Categories page. Lifetime: one history entry, until another one opens a Category or a Restore clears it; module-level so it outlives the page when an editor opens. */
interface OpenedCategoriesState {
  key: string | null;
  ids: ReadonlySet<CategoryId>;
}

const NONE: ReadonlySet<CategoryId> = new Set();

const useOpenedStore = create<OpenedCategoriesState>(() => ({ key: null, ids: NONE }));

onBackupRestored(() => {
  useOpenedStore.setState({ key: null, ids: NONE });
});

export function useOpenedCategories(
  key: string | null,
): readonly [ReadonlySet<CategoryId>, (id: CategoryId) => void] {
  const ids = useOpenedStore((state) => (state.key === key ? state.ids : NONE));
  const open = useCallback(
    (id: CategoryId) => {
      useOpenedStore.setState((state) => ({
        key,
        ids: new Set(state.key === key ? state.ids : NONE).add(id),
      }));
    },
    [key],
  );
  return [ids, open];
}
