import { LoadError } from '@/components/domain';
import { ENTRIES_LOAD_FAILED_TEXT } from '@/shared/lib/load-texts';
import { scheduledPath } from '@/shared/lib/new-entry-address';
import { Link } from 'react-router';

import type { DueStripState } from '../model/due-strip';
import { DUE_STRIP_LABEL } from '../model/scheduled-texts';
import { WaitingRow } from './WaitingRow';

/**
 * The Overview Due Strip: a named region of the due Scheduled rows, with no heading; nothing at
 * all while loading or when nothing is due. A failed read shows its own error and Retry.
 */
export function DueStripView({ state }: { state: DueStripState }) {
  if (state.status === 'error') {
    return <LoadError message={ENTRIES_LOAD_FAILED_TEXT} onRetry={state.retry} />;
  }
  if (state.status !== 'ready' || state.strip === null) return null;
  const { rows, more } = state.strip;
  return (
    <section aria-label={DUE_STRIP_LABEL} className="flex flex-col gap-2">
      <ul className="divide-y overflow-hidden rounded-lg border">
        {rows.map((item) => (
          <li key={item.entry.id}>
            <WaitingRow item={item} books={state.books} onResolve={state.onResolve} />
          </li>
        ))}
      </ul>
      {more !== null && (
        <Link
          to={scheduledPath()}
          className="text-sm font-medium underline-offset-4 hover:underline"
        >
          {more}
        </Link>
      )}
    </section>
  );
}
