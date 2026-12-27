import { useAccounts, useCategories, useRecentEntries } from '@/db';
import type { BookScope, CivilDate } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { useLocation, useNavigate } from 'react-router';

import { type RecentData, recentItems } from '../model/recent';

/** Container for the Recent Activity card: the latest items and how to open one. */
export function useRecent(scope: BookScope, from: CivilDate): RecentData {
  const location = useLocation();
  const navigate = useNavigate();
  const rows = useRecentEntries(from, scope).data;
  const accounts = useAccounts().data;
  const categories = useCategories().data;
  const items =
    rows === undefined || accounts === undefined || categories === undefined
      ? undefined
      : recentItems(rows, accounts, categories);
  return {
    items,
    onOpen: (id) => {
      void navigate(entryPath(id), { state: modalState(location) });
    },
  };
}
