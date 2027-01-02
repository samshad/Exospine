import {
  useAccounts,
  useBooks,
  useCategories,
  useCategoryHelp,
  useCsvExport,
  useFilteredEntries,
  useFilteredTotals,
  useMainCurrency,
  useReadSelectionRows,
  useTaxEnabled,
} from '@/db';
import { useFilterLinks } from '@/db/loans';
import { useBudgets } from '@/db/budgets';
import { useDeviceToday, useFormatting } from '@/components/domain';
import {
  accountLabels,
  activeFilterCount,
  cleanFilter,
  currenciesOfAccounts,
  mainCurrencyFirst,
  summaryRows,
  summaryTooLarge,
  type BookScope,
  type EntryFilter,
  viewedBookOf,
  isFilterActive,
  keepTaxedOnly,
  pairTransferRows,
  resetFilter,
  withTaxedOnlySetting,
} from '@/domain';
import { useCallback, useMemo, useState } from 'react';

import { downloadCsvFrom } from '@/shared/lib/download-csv-from';

import type { EntriesPageData } from '../model/entries-page-data';
import { filteredBudgetId } from '../model/selection-bar';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { buildEntryListItems, listTooLarge } from '@/domain/entries/entry-list-items';
import { loadState } from '@/shared/lib/load-status';
import { nextPageLoader } from '@/shared/lib/next-page';
import { TYPING_DELAY_MS } from '@/shared/lib/typing-delay';
import { type ListAddress, useListFilter } from './use-list-filter';
import { useTickedPress } from '@/components/domain/selection/use-ticked-press';
import { useBulkCategoryAction } from './use-bulk-category';
import { useBulkCopyAction } from './use-bulk-copy';
import { useBulkDeleteAction } from './use-bulk-delete';
import { useBulkMoveAction } from './use-bulk-move';
import { useBulkRemoveBudgetAction } from './use-bulk-remove-budget';
import { useSelection } from './use-selection';

/** Container for the Entries list: loads filtered pages of the Book scope, names and today's date. */
export function useEntriesPage(scope: BookScope, address?: ListAddress): EntriesPageData {
  const accounts = useAccounts();
  const categories = useCategories();
  const budgets = useBudgets();
  const { marks } = useFormatting();
  const stored = useListFilter(address);
  // The Goal and Loan lists load only when the filter holds one of their ids or the panel opens.
  const [panelOpen, setPanelOpen] = useState(false);
  const links = useFilterLinks(scope, stored.filter, panelOpen);
  // Read before any list, so a list never narrows under the person's eyes.
  const tax = useTaxEnabled();
  const taxRead = tax.data !== undefined;
  const taxOn = tax.data ?? false;
  const shown = useMemo(
    () =>
      withTaxedOnlySetting(
        cleanFilter(
          stored.filter,
          accounts.data,
          categories.data,
          budgets.data,
          links.goals,
          links.loans,
        ),
        taxOn,
      ),
    [stored.filter, accounts.data, categories.data, budgets.data, links.goals, links.loans, taxOn],
  );
  const [searchWords, flushSearch] = useDebouncedValue(shown.search, TYPING_DELAY_MS);
  const filter = useMemo<EntryFilter>(
    () => ({ ...shown, search: searchWords }),
    [shown, searchWords],
  );
  const list = useFilteredEntries(filter, scope, taxRead);
  const totals = useFilteredTotals(filter, scope, taxRead);
  const main = useMainCurrency();
  const summary = useMemo(
    () => summaryRows(mainCurrencyFirst(totals.data ?? [], main.data)),
    [totals.data, main.data],
  );
  const booksQuery = useBooks();
  const today = useDeviceToday();
  // Only while the panel asks for it: a mounted read holds up every save on this page.
  const helpRead = useCategoryHelp(today, panelOpen);
  const csvExport = useCsvExport();
  const downloadCsv = useCallback(() => {
    void downloadCsvFrom(
      () => csvExport.exportFiltered(shown, scope),
      `entries_${today}.csv`,
      'No entries match the active filters.',
    );
  }, [csvExport, scope, shown, today]);

  // A Transfer whose other half arrives on a later page shows as a signed row until then.
  const rows = useMemo(
    () => pairTransferRows(list.data?.pages.flatMap((page) => page.entries) ?? []),
    [list.data],
  );
  const items = useMemo(
    () => buildEntryListItems(rows, filter.sort, today, list.hasNextPage, main.data),
    [rows, filter.sort, today, list.hasNextPage, main.data],
  );
  // Select all reads the words as typed and shows them now, so it never uses the old search.
  const selection = useSelection(rows, shown, scope, flushSearch);
  // One for the whole bar: one press waits at a time.
  const press = useTickedPress(selection, useReadSelectionRows());
  const categorising = useBulkCategoryAction(selection, press);
  // While Category waits for its dialog, no other button of the bar starts anything.
  const otherPress: typeof press = categorising.waiting ? () => undefined : press;
  const deleting = useBulkDeleteAction(selection, otherPress);
  const viewedBookId = viewedBookOf(scope, booksQuery.data ?? [])?.id ?? null;
  const moving = useBulkMoveAction(selection, otherPress, viewedBookId);
  const copying = useBulkCopyAction(selection, otherPress, viewedBookId);
  const unbudgeting = useBulkRemoveBudgetAction(selection, otherPress, filteredBudgetId(shown));
  const bulk = {
    actions: {
      ...deleting.actions,
      ...categorising.actions,
      ...moving.actions,
      ...copying.actions,
      ...unbudgeting.actions,
      hints: { account: moving.accountHint, copy: copying.copyHint },
    },
    saving:
      deleting.saving ||
      categorising.saving ||
      moving.saving ||
      copying.saving ||
      unbudgeting.saving,
    categoryDialog: categorising.dialog,
    accountDialog: moving.accountDialog,
    bookDialog: moving.bookDialog,
    copyDialog: copying.dialog,
  };
  // Any filter, search or Sort change clears the selection (D6). With Tax off the choice is kept.
  const write = (next: EntryFilter) => {
    selection.clear();
    stored.setFilter(keepTaxedOnly(next, stored.filter, taxOn));
  };
  const labels = useMemo(() => accountLabels(accounts.data ?? []), [accounts.data]);
  const names = useMemo(
    () => ({
      accounts: labels,
      categories: new Map((categories.data ?? []).map((c) => [c.id, c.name])),
      budgets: new Map((budgets.data ?? []).map((b) => [b.id, b.name])),
      goals: new Map((links.goals ?? []).map((g) => [g.id, g.name])),
      loans: new Map((links.loans ?? []).map((l) => [l.id, l.name])),
    }),
    [labels, categories.data, budgets.data, links.goals, links.loans],
  );
  const currencies = useMemo(() => currenciesOfAccounts(accounts.data ?? []), [accounts.data]);

  const filtered = isFilterActive(filter, marks);
  const queries = [list, accounts, categories, budgets, booksQuery, tax, main];

  return {
    ...loadState(queries),
    items,
    scope,
    filter: shown,
    filtered,
    summary,
    tooLarge: (filtered && summaryTooLarge(summary)) || listTooLarge(items),
    moreFiltersCount: activeFilterCount(shown, marks),
    names,
    accounts: accounts.data ?? [],
    currencies,
    setFilter: write,
    resetFilters: () => {
      write(resetFilter(shown));
    },
    selection,
    bulk,
    accountLabels: labels,
    categories: categories.data ?? [],
    help: helpRead.help,
    budgets: budgets.data ?? [],
    goals: links.goals ?? [],
    loans: links.loans ?? [],
    // The panel copies the filter when it opens, so it opens only once the setting is known.
    panel: {
      open: panelOpen && taxRead && helpRead.ready,
      setOpen: setPanelOpen,
      showTaxedOnly: taxOn,
    },
    csvShut: !taxRead,
    books: booksQuery.data ?? [],
    rowsAreOld: searchWords !== shown.search,
    hasNextPage: list.hasNextPage,
    isFetchingNextPage: list.isFetchingNextPage,
    fetchNextPage: nextPageLoader(list),
    today,
    isExportingCsv: csvExport.isExporting,
    downloadCsv,
  };
}
