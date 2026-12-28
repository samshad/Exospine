import {
  useAccountPeriodEntries,
  useAccounts,
  useAccountSummaries,
  useBooks,
  useCategories,
  useFilteredEntries,
} from '@/db';
import {
  accountPeriodTotals,
  ALL_BOOKS_SCOPE,
  type Account,
  type CategoryId,
  type CategoryKind,
  categoryBreakdown,
  checkAccountClose,
  EMPTY_FILTER,
  type EntryFilter,
  parseAccountId,
  type Period,
} from '@/domain';
import { loadState, retryFailed } from '@/shared/lib/load-status';
import { useNextPageButton } from '@/shared/lib/next-page';
import { useMemo, useState } from 'react';

import type { AccountDetailsData, AccountLookup } from '../model/account-details-data';
import { accountDetailsTooLarge } from '../model/account-details-too-large';
import { buildAccountDayGroups } from '../model/account-details-entries';
import { useDeviceToday } from '@/components/domain';
import type { CycleStartDayRead } from './use-account-period';
import { useAccountTransferPartners } from './use-account-transfer-partners';
import { useAccountDeleteActions } from './use-delete-account';
import { useAccountMergeActions } from './use-merge-accounts';

/** Finds the Account named in the address; the details only load once it exists. */
export function useAccountLookup(rawId: string): AccountLookup {
  const accounts = useAccounts();
  const parsed = parseAccountId(rawId);
  if (accounts.isError) {
    return {
      status: 'error',
      retry: () => {
        retryFailed([accounts]);
      },
    };
  }
  if (!accounts.isSuccess) return { status: 'loading' };
  const found = parsed.ok ? accounts.data.find((account) => account.id === parsed.value) : null;
  return found === undefined || found === null
    ? { status: 'not-found' }
    : { status: 'found', account: found };
}

/** Container for the details of one stored Account: balance, period totals, Categories. */
export function useAccountDetails(
  account: Account,
  period: Period,
  cycleQuery: CycleStartDayRead,
): AccountDetailsData {
  const summaries = useAccountSummaries();
  const accounts = useAccounts();
  const books = useBooks();
  const categories = useCategories();
  const today = useDeviceToday();
  const [correcting, setCorrecting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [side, setSide] = useState<CategoryKind>('expense');
  const [selectedCategoryId, setSelectedCategoryId] = useState<CategoryId | null>(null);
  const entries = useAccountPeriodEntries(account.id, period);

  const filter = useMemo<EntryFilter>(
    () => ({
      ...EMPTY_FILTER,
      accountIds: [account.id],
      from: period.from,
      to: period.to,
      categoryIds: selectedCategoryId === null ? [] : [selectedCategoryId],
      sort: 'newest',
    }),
    [account.id, period.from, period.to, selectedCategoryId],
  );
  const filtered = useFilteredEntries(filter, ALL_BOOKS_SCOPE);
  const loadMoreEntries = useNextPageButton(filtered, filter);
  const loadedEntries = useMemo(
    () => filtered.data?.pages.flatMap((page) => page.entries) ?? null,
    [filtered.data],
  );
  const dayGroups = useMemo(
    () =>
      loadedEntries === null
        ? null
        : buildAccountDayGroups(loadedEntries, today, account.currency, filtered.hasNextPage),
    [loadedEntries, today, account.currency, filtered.hasNextPage],
  );
  const transferPartners = useAccountTransferPartners(account.id, loadedEntries, accounts.data);
  const deleteActions = useAccountDeleteActions(account);
  const mergeActions = useAccountMergeActions(account);

  const totals = useMemo(
    () =>
      entries.data === undefined || categories.data === undefined
        ? null
        : accountPeriodTotals(entries.data, categories.data),
    [entries.data, categories.data],
  );
  const rows = useMemo(
    () =>
      entries.data === undefined || categories.data === undefined
        ? null
        : categoryBreakdown(entries.data, categories.data, side),
    [entries.data, categories.data, side],
  );

  const balance = summaries.data?.get(account.id)?.balance ?? 0;
  const queries = [summaries, accounts, books, categories, entries, filtered, cycleQuery];
  return {
    ...loadState(queries),
    tooLarge: accountDetailsTooLarge({ balance, totals, rows, dayGroups }),
    canClose: checkAccountClose(account).ok,
    account,
    id: account.id,
    name: account.name,
    currency: account.currency,
    isClosed: account.isClosed,
    isDefault: account.isDefault,
    balance,
    correcting,
    onCorrect: () => {
      setCorrecting(true);
    },
    onCorrectClose: () => {
      setCorrecting(false);
    },
    closing,
    onCloseAccount: () => {
      setClosing(true);
    },
    onCloseAccountDone: () => {
      setClosing(false);
    },
    totals,
    side,
    onSide: setSide,
    rows,
    selectedCategoryId,
    onSelectCategory: setSelectedCategoryId,
    dayGroups,
    transferPartners,
    categories: categories.data ?? [],
    books: books.data ?? [],
    hasMoreEntries: filtered.hasNextPage,
    isLoadingMoreEntries: filtered.isFetchingNextPage,
    onLoadMoreEntries: loadMoreEntries,
    ...deleteActions,
    ...mergeActions,
  };
}
