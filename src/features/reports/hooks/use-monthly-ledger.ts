import { entryTagLabel } from '@/components/domain/loan-tag';
import { periodFromParam } from '@/components/domain/period/period-param';
import {
  LEDGER_NARROWING,
  useAccounts,
  useBooks,
  useCategories,
  useFilteredCount,
  useFilteredEntries,
  useFilteredTotals,
  useMainCurrency,
  useTaxEnabled,
} from '@/db';
import { useBudgets } from '@/db/budgets';
import {
  accountLabels,
  ALL_BOOKS_SCOPE,
  type AmountBasis,
  type BookScope,
  type EntryFilter,
  ledgerFileName,
  mainCurrencyFirst,
  pairTransferRows,
  summaryRows,
  summaryTooLarge,
} from '@/domain';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';
import { loadState } from '@/shared/lib/load-status';
import { nextPageLoader } from '@/shared/lib/next-page';
import { modalState, type PageAddress } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { useMemo } from 'react';

import { ledgerOwner } from '../model/ledger-owner';
import {
  ledgerFilter,
  ledgerMonth,
  ledgerRows,
  ledgerScope,
  type MonthlyLedgerData,
} from '../model/ledger-data';

import { ledgerSessionStore } from './report-session-storage';
import { monthNav } from './month-nav';
import { useReportPage } from './use-report-page';
import { useReportFiltersPanel } from './use-report-filters-panel';
import { useLedgerCsv } from './use-ledger-csv';

/**
 * Container for the Monthly Ledger: the month's Posted Entries oldest first, their count and totals,
 * in the Book and Filters the session holds (under the history key, ADR 0018). The month lives in
 * `?month=` (written only by the person, and never behind a dialog); with none it follows today across
 * midnight. One Account's ledger (`accountId` given) reads every Book and ignores `topBar`.
 */
export function useMonthlyLedger(
  topBar: BookScope | undefined,
  address?: PageAddress,
  accountId?: string,
): MonthlyLedgerData {
  const { today, location, navigate, search, readOnly, session, update } = useReportPage(
    ledgerSessionStore,
    address,
  );
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const month = ledgerMonth(
    periodFromParam(new URLSearchParams(search).get('month'), 1, today),
    today,
  );

  const accounts = useAccounts();
  const categories = useCategories();
  const budgets = useBudgets();
  const books = useBooks();
  // Read before any list, so a list never narrows under the person's eyes.
  const tax = useTaxEnabled();
  const taxRead = tax.data !== undefined;
  const taxOn = tax.data ?? false;
  // While Tax is off the session keeps the choice, and nothing reads it.
  const basis: AmountBasis = taxOn && session.basis === 'pre-tax' ? 'pre-tax' : 'full';
  const owner = ledgerOwner(accountId, accounts.data);
  // A bank statement knows nothing of Books: one Account's ledger reads them all.
  const scope =
    owner.account === null
      ? ledgerScope(session.scope, topBar ?? ALL_BOOKS_SCOPE, books.data)
      : ALL_BOOKS_SCOPE;
  // An address that names no known Account (an id that does not parse, or one not there) reads no Entries.
  const readable = owner.account === null || (owner.id !== null && owner.account.name !== null);
  const {
    filter: shown,
    filtersCount,
    panel,
  } = useReportFiltersPanel({
    session,
    update,
    scope,
    accounts: accounts.data,
    categories: categories.data,
    budgets: budgets.data,
    oneAccount: accountId !== undefined,
    taxedOnly: taxOn,
  });
  const filter = useMemo<EntryFilter>(
    () => ledgerFilter(shown, month, owner.id),
    [shown, month, owner.id],
  );
  // While Tax is off a financed start is a plain Loan row, which no Category choice finds.
  const narrowing = taxOn ? LEDGER_NARROWING : undefined;
  const csv = useLedgerCsv(
    filter,
    scope,
    ledgerFileName(
      month,
      owner.account === null
        ? { scope, books: books.data ?? [] }
        : { accountName: owner.account.name ?? '' },
    ),
    narrowing,
  );
  // An Account that is not there (a wrong or deleted address) shows the ledger's error state.
  const missing = owner.account !== null && accounts.isSuccess && owner.account.name === null;

  const reading = readable && taxRead;
  const list = useFilteredEntries(filter, scope, reading, narrowing);
  const totals = useFilteredTotals(filter, scope, reading, basis, narrowing);
  const count = useFilteredCount(filter, scope, reading, narrowing);
  // A Loan row with tax is a financed start (ADR 0056): the only one that shows tax.
  const starts = useFilteredEntries(
    { ...filter, types: ['loan'], taxedOnly: true },
    scope,
    reading && taxOn,
    narrowing,
  );
  const main = useMainCurrency();
  const reads = [list, totals, count, accounts, categories, budgets, books, tax, main];
  // The starts are waited for too: without them the row would show its full amount and no tax.
  const base = loadState(taxOn ? [...reads, starts] : reads);
  const summary = useMemo(
    () => summaryRows(mainCurrencyFirst(totals.data ?? [], main.data)),
    [totals.data, main.data],
  );
  const labels = useMemo(() => accountLabels(accounts.data ?? []), [accounts.data]);
  const rows = useMemo(
    () =>
      ledgerRows(
        pairTransferRows(list.data?.pages.flatMap((page) => page.entries) ?? []),
        labels,
        categories.data ?? [],
        entryTagLabel,
        new Set(starts.data?.pages.flatMap((page) => page.entries.map((entry) => entry.id))),
      ),
    [list.data, labels, categories.data, starts.data],
  );

  const nav = monthNav({ today, location, navigate, readOnly }, month);

  return {
    status: missing ? 'error' : base.status,
    retry: missing
      ? () => {
          void accounts.refetch();
        }
      : base.retry,
    account: owner.account,
    csv,
    csvShut: !taxRead,
    month,
    count: count.data ?? 0,
    rows,
    taxOn,
    basis,
    pickBasis: (next) => {
      update((before) => ({ ...before, basis: next }));
    },
    summary,
    tooLarge: summaryTooLarge(summary),
    filter,
    wide,
    hasMore: list.hasNextPage,
    loadMore: nextPageLoader(list),
    books: books.data ?? [],
    scope,
    filtersCount,
    // The panel copies the filter when it opens, so it opens only once the setting is known.
    panel: { ...panel, open: panel.open && taxRead },
    ...nav,
    switchBook: (next) => {
      update((before) => ({ ...before, scope: next }));
    },
    openEntry: (id) => {
      void navigate(entryPath(id), { state: modalState(location) });
    },
  };
}
