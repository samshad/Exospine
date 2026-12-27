import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import type { SavedTitleRowData } from '../model/saved-title-rows';

/** One Saved Title: its text, an "Exact" chip when it matches exactly, and its Category. */
export function SavedTitleRow({ row }: { row: SavedTitleRowData }) {
  const location = useLocation();
  return (
    <Link
      to={`/settings/saved-titles/${row.id}`}
      state={modalState(location)}
      className="flex items-center gap-3 rounded-md px-3 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="font-medium">{row.pattern}</span>
      {row.exact && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          Exact
        </span>
      )}
      {row.path !== null && (
        <span className="ml-auto text-sm text-muted-foreground">{row.path}</span>
      )}
    </Link>
  );
}
