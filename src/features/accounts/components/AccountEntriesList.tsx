import { EntryRow, MoneyAmount } from '@/components/domain';
import { entryTagLabel } from '@/components/domain/loan-tag';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { useLocation, useNavigate } from 'react-router';

import type { AccountDetailsData } from '../model/account-details-data';
import { entryRowPresentation } from '../model/account-details-entries';

/** Region 7: the Account's Entries for the selected period and optional Category filter, grouped by day. */
export function AccountEntriesList({ data }: { data: AccountDetailsData }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { dayGroups } = data;

  return (
    <section aria-labelledby="account-entries" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="account-entries" className="text-xl font-semibold">
          Entries
        </h2>
        {data.selectedCategoryId !== null && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              data.onSelectCategory(null);
            }}
          >
            Clear filter
          </Button>
        )}
      </div>
      {dayGroups !== null && dayGroups.length === 0 && (
        <p className="text-sm text-muted-foreground">No entries found</p>
      )}
      {dayGroups !== null && dayGroups.length > 0 && (
        <div className="flex flex-col gap-3">
          {dayGroups.map((group) => (
            <div key={group.date} className="overflow-hidden rounded-lg border">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-muted/50 px-3 py-2 text-sm font-medium">
                <h3 className="text-sm font-medium">{group.label}</h3>
                {group.net !== null && (
                  <span className="shrink-0 tabular-nums">
                    {'Net: '}
                    <MoneyAmount value={group.net} currency={data.currency} plusSign />
                  </span>
                )}
              </div>
              <ul className="divide-y">
                {group.entries.map((entry) => {
                  const { categoryName } = entryRowPresentation(
                    entry,
                    data.categories,
                    data.transferPartners,
                  );
                  return (
                    <li key={entry.id}>
                      <EntryRow
                        entry={entry}
                        accountName={null}
                        categoryName={categoryName}
                        tagLabel={entryTagLabel(entry)}
                        books={data.books}
                        onOpen={() => {
                          void navigate(entryPath(entry.id), { state: modalState(location) });
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {data.hasMoreEntries && (
            <Button
              type="button"
              variant="outline"
              onClick={data.onLoadMoreEntries}
              disabled={data.isLoadingMoreEntries}
              className="self-start"
            >
              Load more
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
