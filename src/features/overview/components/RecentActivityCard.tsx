import { EntryRow } from '@/components/domain';
import { loanTagLabel } from '@/components/domain/loan-tag';
import type { Book } from '@/domain';
import { Link } from 'react-router';

import type { RecentData } from '../model/recent';

/** The latest Entries: heading with "See all →", then the rows or the empty line. */
export function RecentActivityCard({ data, books }: { data: RecentData; books: readonly Book[] }) {
  const { items, onOpen } = data;
  return (
    <section aria-labelledby="overview-recent-heading" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="overview-recent-heading" className="text-lg font-semibold whitespace-nowrap">
          Recent Activity
        </h2>
        <Link to="/entries" className="text-sm whitespace-nowrap text-primary hover:underline">
          See all →
        </Link>
      </div>
      {items?.length === 0 && (
        <p className="text-sm text-muted-foreground">No entries in the last two months.</p>
      )}
      {items !== undefined && items.length > 0 && (
        <div className="overflow-hidden rounded-md border">
          {items.map((item) => (
            <EntryRow
              key={item.entry.id}
              entry={item.entry}
              accountName={item.accountName}
              categoryName={item.categoryName}
              books={books}
              tagLabel={loanTagLabel(item.entry)}
              onOpen={() => {
                onOpen(item.entry.id);
              }}
              {...(item.pair === undefined ? {} : { pair: item.pair })}
            />
          ))}
        </div>
      )}
    </section>
  );
}
