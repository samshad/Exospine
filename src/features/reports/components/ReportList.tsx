import { EntryRow, useLoadMoreSentinel } from '@/components/domain';
import { DayHeader } from '@/components/domain/DayHeader';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { useLocation, useNavigate } from 'react-router';

import type { ReportResultsData } from '../model/custom-report-data';

/**
 * Every matching Entry by day, newest day first; more load as the end scrolls into view. A Refund
 * is tagged "Sales refund" or "Purchase refund". A tap opens the editor over the report.
 */
export function ReportList({ results }: { results: ReportResultsData }) {
  const location = useLocation();
  const navigate = useNavigate();
  const end = useLoadMoreSentinel(results.hasMore, results.items, results.onMore);
  return (
    <div className="min-w-0 overflow-hidden rounded-md border">
      {results.items.map((item) =>
        item.type === 'day' ? (
          <DayHeader key={`day-${item.date}`} label={item.label} nets={item.nets} />
        ) : (
          <EntryRow
            key={item.entry.id}
            entry={item.entry}
            accountName={item.accountName}
            categoryName={item.categoryName}
            books={results.books}
            tagLabel={item.tagLabel}
            onOpen={() => {
              void navigate(entryPath(item.entry.id), { state: modalState(location) });
            }}
          />
        ),
      )}
      {results.hasMore && <div ref={end} aria-hidden="true" className="h-1" />}
    </div>
  );
}
