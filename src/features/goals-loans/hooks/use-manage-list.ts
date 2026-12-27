import { matchesSearch, useHeldOrder } from '@/components/domain';
import { useBackClearsSearch } from '@/shared/hooks/use-back-clears-search';
import { type LoadState } from '@/shared/lib/load-status';
import { movedOrder } from '@/shared/lib/reorder';
import { useMemo, useState } from 'react';

import { type ManageListData, type ManageRow, manageRows } from '../model/manage-rows';

/**
 * Container for a Manage page: the search and the shown order (held until it is saved). A move is
 * written at once through `write`, which gets every stored item (open, then archived) and the new
 * order of all their ids.
 */
export function useManageList<
  Id extends string,
  Source extends { readonly id: Id },
  Item extends ManageRow<Id>,
>({
  open: openData,
  archived: archivedData,
  state,
  toItem,
  write,
}: {
  open: readonly Source[] | undefined;
  archived: readonly Source[] | undefined;
  state: LoadState;
  /** A stable function: the rows are only rebuilt when the stored items change. */
  toItem: (source: Source) => Item;
  write: (
    order: { current: readonly Source[]; orderedIds: readonly Id[] },
    options: { onError: (error: unknown) => void },
  ) => void;
}): ManageListData<Id, Item> {
  const [search, setSearch] = useState('');
  useBackClearsSearch(search, () => {
    setSearch('');
  });

  const open = useMemo(() => (openData ?? []).map(toItem), [openData, toItem]);
  const archived = useMemo(() => (archivedData ?? []).map(toItem), [archivedData, toItem]);

  const { held, moveTo } = useHeldOrder({
    open,
    write: (next, options) => {
      write(
        {
          current: [...(openData ?? []), ...(archivedData ?? [])],
          orderedIds: [...next, ...archived.map((item) => item.id)],
        },
        options,
      );
    },
  });

  const model =
    state.status === 'ready'
      ? manageRows({
          open,
          archived,
          held,
          matches: (name) => matchesSearch(name, search),
          search,
        })
      : null;

  const onMoveTo = (id: Id, index: number) => {
    const target = model?.active[index]?.id;
    if (target === undefined) return;
    moveTo(movedOrder(open, held, id, target));
  };

  return { ...state, model, search, onSearch: setSearch, onMoveTo };
}
