import { LoadError, useLoadMoreSentinel } from '@/components/domain';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { useId } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { TAX_REPORT_ERROR_TEXT } from '../model/report-texts';
import type { TaxedEntriesData } from '../model/taxed-entry-row';
import { TAXED_ENTRIES_TEXT } from '../model/tax-report-texts';
import { TaxedEntryRow } from './TaxedEntryRow';

/** The Entries with tax in them; more load as the end scrolls into view. A tap opens the editor. */
export function TaxedEntries({ data }: { data: TaxedEntriesData }) {
  const headingId = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const end = useLoadMoreSentinel(data.hasMore, data.rows, data.onMore);
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="text-lg font-semibold">
          {TAXED_ENTRIES_TEXT}
        </h3>
        <p className="text-sm text-muted-foreground">{data.countText}</p>
      </div>
      <ul className="min-w-0 divide-y overflow-hidden rounded-lg border">
        {data.rows.map((row) => (
          <li key={row.id}>
            <TaxedEntryRow
              row={row}
              onOpen={() => {
                void navigate(entryPath(row.id), { state: modalState(location) });
              }}
            />
          </li>
        ))}
      </ul>
      {data.moreFailed ? (
        <LoadError message={TAX_REPORT_ERROR_TEXT} onRetry={data.onMore} />
      ) : (
        data.hasMore && <div ref={end} aria-hidden="true" className="h-1" />
      )}
    </section>
  );
}
