import { EntryFilterBar, FiltersPanel, LoadError, TooLargeNotice } from '@/components/domain';
import { hasActiveBusinessBook } from '@/domain';
import { Button } from '@/components/ui/button';
import { DOWNLOAD_CSV_TEXT } from '@/shared/lib/common-texts';
import { modalState } from '@/shared/lib/modal-route';
import {
  CALENDAR_PATH,
  entryPath,
  newEntryPath,
  scheduledPath,
  SUBSCRIPTIONS_PATH,
} from '@/shared/lib/new-entry-address';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import { CsvButton } from '@/components/domain/CsvButton';
import { SelectionBar } from '@/components/domain/selection/SelectionBar';
import { Link, useLocation, useNavigate } from 'react-router';

import {
  CALENDAR_LINK_TEXT,
  LOAD_FAILED_LIST_TEXT,
  SCHEDULED_LINK_TEXT,
  SUBSCRIPTIONS_LINK_TEXT,
} from '../model/entry-messages';
import type { EntriesPageData } from '../model/entries-page-data';
import { BulkAccountDialog } from './BulkAccountDialog';
import { BulkBookDialog } from './BulkBookDialog';
import { BulkCategoryDialog } from './BulkCategoryDialog';
import { CopyToAccountDialog } from './CopyToAccountDialog';
import { EntryList } from './EntryList';
import { SummaryLine } from '@/components/domain/SummaryLine';

/** The Entries Workspace: newest first, grouped by day, or a friendly empty state. */
export function EntriesPageView({ page }: { page: EntriesPageData }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { selection } = page;
  const panelFocus = useReturnFocus();
  const newEntry = (
    <Button asChild>
      <Link to={newEntryPath()} state={modalState(location)}>
        New Entry
      </Link>
    </Button>
  );

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Entries</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline">
            <Link to={CALENDAR_PATH}>{CALENDAR_LINK_TEXT}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={scheduledPath()}>{SCHEDULED_LINK_TEXT}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={SUBSCRIPTIONS_PATH}>{SUBSCRIPTIONS_LINK_TEXT}</Link>
          </Button>
          {newEntry}
        </div>
      </header>
      {page.tooLarge && <TooLargeNotice scope={page.scope} filter={page.filter} />}
      <EntryFilterBar
        filter={page.filter}
        moreFiltersCount={page.moreFiltersCount}
        names={page.names}
        onChange={page.setFilter}
        onOpenFilters={() => {
          panelFocus.remember();
          page.panel.setOpen(true);
        }}
        extraActions={
          <CsvButton
            label={DOWNLOAD_CSV_TEXT}
            busy={page.isExportingCsv}
            shut={page.csvShut}
            onDownload={page.downloadCsv}
          />
        }
        replacement={
          selection.active ? (
            <SelectionBar
              state={selection.bar}
              showBook={hasActiveBusinessBook(page.books)}
              saving={page.bulk.saving}
              actions={page.bulk.actions}
              onSelectAll={selection.selectAll}
              onEdit={(id) => {
                void navigate(entryPath(id), { state: modalState(location) });
              }}
              onClear={selection.clear}
            />
          ) : null
        }
      />
      <FiltersPanel
        open={page.panel.open}
        filter={page.filter}
        categories={page.categories}
        help={page.help}
        showStatus
        budgets={page.budgets}
        goals={page.goals}
        loans={page.loans}
        accounts={page.accounts}
        currencies={page.currencies}
        showTaxedOnly={page.panel.showTaxedOnly}
        onOpenChange={page.panel.setOpen}
        onApply={page.setFilter}
        onCloseAutoFocus={panelFocus.onCloseAutoFocus}
      />
      {page.filter.statuses.some((status) => status !== 'posted') && (
        <p className="text-sm text-muted-foreground">Totals count paid entries only.</p>
      )}
      {page.filtered && <SummaryLine rows={page.summary} />}
      {page.bulk.categoryDialog && <BulkCategoryDialog data={page.bulk.categoryDialog} />}
      {page.bulk.accountDialog && <BulkAccountDialog data={page.bulk.accountDialog} />}
      {page.bulk.bookDialog && <BulkBookDialog data={page.bulk.bookDialog} />}
      {page.bulk.copyDialog && <CopyToAccountDialog {...page.bulk.copyDialog} />}
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />
      )}
      {page.status === 'ready' && page.items.length === 0 && page.filtered && (
        <div className="flex flex-col items-center gap-3 rounded-md border px-4 py-12 text-center">
          <p className="font-medium">No entries match your current filters.</p>
          <p className="text-sm text-muted-foreground">
            Try clearing the search text or one of the filters.
          </p>
          <Button type="button" variant="outline" onClick={page.resetFilters}>
            Reset Filters
          </Button>
        </div>
      )}
      {page.status === 'ready' && page.items.length === 0 && !page.filtered && (
        <div className="flex flex-col items-center gap-3 rounded-md border px-4 py-12 text-center">
          <p className="font-medium">No entries yet.</p>
          <p className="text-sm text-muted-foreground">
            Add an expense, income, or transfer to get started.
          </p>
          {newEntry}
        </div>
      )}
      {page.status === 'ready' && page.items.length > 0 && (
        <EntryList
          items={page.items}
          accountLabels={page.accountLabels}
          categories={page.categories}
          books={page.books}
          selection={selection}
          rowsAreOld={page.rowsAreOld}
          hasNextPage={page.hasNextPage}
          isFetchingNextPage={page.isFetchingNextPage}
          fetchNextPage={page.fetchNextPage}
        />
      )}
      {page.status === 'ready' && (
        <footer className="flex justify-center">
          <Link
            to="/settings/recently-deleted"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Recently Deleted
          </Link>
        </footer>
      )}
    </section>
  );
}
