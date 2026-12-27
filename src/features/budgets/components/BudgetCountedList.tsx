import { EntryRow, useLoadMoreSentinel } from '@/components/domain';
import { loanTagLabel } from '@/components/domain/loan-tag';
import type { Book, CivilDate, Entry } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { Link, useLocation, useNavigate } from 'react-router';

import { NO_COUNTED_ENTRIES_TEXT, SHOW_ALL_TEXT } from '../model/budget-detail-text';

export interface CountedDay {
  readonly date: CivilDate;
  readonly label: string;
  readonly rows: readonly {
    readonly entry: Entry;
    readonly accountName: string;
    readonly categoryName: string | null;
  }[];
}

/** The Entries the Budget counts, newest first by day; more load as the end of the list scrolls into view. */
export function BudgetCountedList({
  days,
  showAllTo,
  filtered,
  pending,
  onShowAll,
  books,
  hasMore,
  onMore,
}: {
  days: readonly CountedDay[];
  showAllTo: string | null;
  filtered: boolean;
  pending: boolean;
  onShowAll: () => void;
  books: readonly Book[];
  hasMore: boolean;
  onMore: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const end = useLoadMoreSentinel(hasMore, days, onMore);
  return (
    <section aria-labelledby="budget-entries" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="budget-entries" className="text-xl font-semibold">
          Entries
        </h2>
        {filtered && (
          <button
            type="button"
            onClick={onShowAll}
            className="text-sm font-medium underline underline-offset-4"
          >
            {SHOW_ALL_TEXT}
          </button>
        )}
        {!filtered && showAllTo !== null && (
          <Link to={showAllTo} className="text-sm font-medium underline underline-offset-4">
            {SHOW_ALL_TEXT}
          </Link>
        )}
      </div>
      {days.length === 0 && !pending && (
        <p className="text-sm text-muted-foreground">{NO_COUNTED_ENTRIES_TEXT}</p>
      )}
      {days.map((day) => (
        <div key={day.date} className="overflow-hidden rounded-lg border">
          <h3 className="bg-muted/50 px-3 py-2 text-sm font-medium">{day.label}</h3>
          <ul className="divide-y">
            {day.rows.map((row) => (
              <li key={row.entry.id}>
                <EntryRow
                  entry={row.entry}
                  accountName={row.accountName}
                  categoryName={row.categoryName}
                  books={books}
                  tagLabel={loanTagLabel(row.entry)}
                  onOpen={() => {
                    void navigate(entryPath(row.entry.id), { state: modalState(location) });
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {hasMore && <div ref={end} aria-hidden="true" className="h-1" />}
    </section>
  );
}
