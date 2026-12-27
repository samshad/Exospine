import { onBackupRestored } from '@/db';
import type { AccountId } from '@/domain';
import { useCallback } from 'react';
import { create } from 'zustand';

/** Owner: the Accounts feature (Manage & Reorder). Lifetime: one page visit, until Done, Cancel or a Restore clears it; module-level so it outlives the page when the row editor opens. */
interface HeldOrderState {
  key: string | null;
  ids: readonly AccountId[] | null;
  set: (key: string | null, ids: readonly AccountId[] | null) => void;
}

const useHeldOrderStore = create<HeldOrderState>((set) => ({
  key: null,
  ids: null,
  set: (key, ids) => {
    set({ key, ids });
  },
}));

onBackupRestored(() => {
  useHeldOrderStore.getState().set(null, null);
});

/** The unsaved Manage & Reorder order of one visit, keyed by that page's history key (#78): the row editor's background and Back both find it. */
export function useHeldAccountOrder(
  key: string | null,
): readonly [readonly AccountId[] | null, (ids: readonly AccountId[] | null) => void] {
  const ids = useHeldOrderStore((state) => (key !== null && state.key === key ? state.ids : null));
  const setIds = useCallback(
    (next: readonly AccountId[] | null) => {
      useHeldOrderStore.getState().set(key, next);
    },
    [key],
  );
  return [ids, setIds];
}
