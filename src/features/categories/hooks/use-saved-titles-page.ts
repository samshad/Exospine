import { useAutoAddTitles, useCategories, useSavedTitles, useSetAutoAddTitles } from '@/db';
import { loadState } from '@/shared/lib/load-status';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useMemo, useState } from 'react';

import { SWITCH_FAILED_TEXT } from '../model/saved-title-messages';
import { buildSavedTitleRows } from '../model/saved-title-rows';
import type { SavedTitlesPageData } from '../model/saved-titles-data';

/** Container for the Saved Titles page: the rules A to Z, the search text and the switch. */
export function useSavedTitlesPage(): SavedTitlesPageData {
  const titles = useSavedTitles();
  const categories = useCategories();
  const autoAdd = useAutoAddTitles();
  const write = useSetAutoAddTitles();
  const [search, setSearch] = useState('');
  const rows = useMemo(
    () => buildSavedTitleRows(titles.data ?? [], categories.data ?? [], search),
    [titles.data, categories.data, search],
  );
  return {
    ...loadState([titles, categories]),
    rows,
    empty: (titles.data ?? []).length === 0,
    search,
    setSearch,
    autoAdd: autoAdd.data ?? true,
    autoAddLoaded: autoAdd.isSuccess,
    setAutoAdd: (on) => {
      write.mutate(on, {
        onError: (error) => {
          toastIfNotKept(error, SWITCH_FAILED_TEXT);
        },
      });
    },
  };
}
