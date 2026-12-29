import { Badge } from '@/components/ui/badge';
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
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="min-w-0 font-medium wrap-anywhere">{row.pattern}</span>
      {row.exact && <Badge variant="secondary">Exact</Badge>}
      {row.path !== null && (
        <span className="ml-auto min-w-0 text-sm wrap-anywhere text-muted-foreground">
          {row.path}
        </span>
      )}
    </Link>
  );
}
