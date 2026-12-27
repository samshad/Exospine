import { Link } from 'react-router';

import { type BookScope, EMPTY_FILTER, filterToSearch, type EntryFilter } from '@/domain';

import { SHOW_LARGEST_LABEL, TOO_LARGE_NOTICE_TEXT } from './too-large';
import { useSetTopBarScope } from './top-bar-scope';

/**
 * Says a total is too large to show, with a link to Entries sorted by Largest
 * amount so the mistyped one is easy to find. Keeps `filter` when given. Entries follows the top
 * bar, so the link sets it to `scope`: Books that hold every amount in the total.
 */
export function TooLargeNotice({ scope, filter }: { scope: BookScope; filter?: EntryFilter }) {
  const setTopBarScope = useSetTopBarScope();
  const search = filterToSearch({ ...(filter ?? EMPTY_FILTER), sort: 'largest' });
  return (
    <div
      role="status"
      className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-sm"
    >
      <span>{TOO_LARGE_NOTICE_TEXT}</span>
      <Link
        to={`/entries?${search}`}
        onClick={() => {
          setTopBarScope(scope);
        }}
        className="font-medium underline"
      >
        {SHOW_LARGEST_LABEL}
      </Link>
    </div>
  );
}
