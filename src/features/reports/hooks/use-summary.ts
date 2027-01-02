import { useDeviceToday } from '@/components/domain';
import {
  type PeriodPickerState,
  usePeriodPicker,
} from '@/components/domain/period/use-period-picker';
import {
  useAccounts,
  useCategories,
  useCategoryHelp,
  useCycleStartDay,
  useMainCurrency,
  useSetCycleStartDay,
  useSummaryTotals,
  useUsedInRange,
} from '@/db';
import { useLoanTotals } from '@/db/loans';
import {
  type AccountId,
  type BookScope,
  type CategoryId,
  DEFAULT_CYCLE_START_DAY,
  hiddenCategories,
  isWithin,
  loanAsOf,
  mainCurrencyFirst,
  summaryBlocks,
  waitingRanges,
  withoutHidden,
} from '@/domain';
import { usePageHistoryKey } from '@/shared/hooks/use-page-history-key';
import { foldQueryStatus, retryFailed } from '@/shared/lib/load-status';
import { toggled } from '@/shared/lib/list-sets';
import type { PageAddress } from '@/shared/lib/modal-route';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  accountChips,
  blocksTooLarge,
  categoryChips,
  idsOfParam,
  idsWhileClosed,
  knownIds,
  largestFilter,
  summaryFilter,
  type SummaryData,
  type SummaryMode,
} from '../model/summary-data';
import { summarySessionStore } from './report-session-storage';
import { useHeldSession } from './use-held-session';
import { useSummaryCsv } from './use-summary-csv';

/**
 * Container for Summary: the picked period (in the address, as Account details), the chips (in
 * `?accounts=` and `?categories=`), and one block per currency for the Book scope. Behind a dialog the
 * page only reads: the address is never rewritten.
 */
export function useSummary(
  scope: BookScope,
  address?: PageAddress,
): { ready: boolean; picker: PeriodPickerState; data: SummaryData } {
  const today = useDeviceToday();
  const [, setParams] = useSearchParams();
  const { key, search, readOnly } = usePageHistoryKey(address);
  const session = useHeldSession(summarySessionStore, key, readOnly);
  const cycle = useCycleStartDay();
  const setCycleStartDay = useSetCycleStartDay();
  const picker = usePeriodPicker({
    search: address?.search,
    cycleStartDay: cycle.data ?? DEFAULT_CYCLE_START_DAY,
    onCycleStartDay: setCycleStartDay.mutateAsync,
  });
  const { period } = picker;

  const accounts = useAccounts();
  const categories = useCategories();
  const helpRead = useCategoryHelp(today);
  const query = new URLSearchParams(search);
  const used = useUsedInRange(summaryFilter(period, [], []), scope);
  // While a new period or Book is read, the Category chips keep the last answer, so the row stays.
  const [lastUsed, setLastUsed] = useState(used.data);
  if (used.data !== undefined && used.data !== lastUsed) setLastUsed(used.data);
  // Latched: only the first load waits for the chips, so the row never empties again.
  const answered = (used.data !== undefined || used.isError) && helpRead.ready;
  const [wasAnswered, setWasAnswered] = useState(answered);
  if (answered && !wasAnswered) setWasAnswered(true);
  // Only a chosen id that has a chip counts: an open Account of another Book narrows nothing, so the
  // figures and the chips always agree. A chosen closed Account or archived Category keeps its chip.
  const wantedAccounts = idsOfParam(query.get('accounts'));
  const wantedCategories = idsOfParam(query.get('categories'));
  const accountIds = knownIds(
    wantedAccounts,
    accountChips(accounts.data ?? [], scope, [], knownIds(wantedAccounts, accounts.data ?? [])),
  );
  const categoryIds = knownIds(
    wantedCategories,
    categoryChips(categories.data ?? [], [], knownIds(wantedCategories, categories.data ?? [])),
  );
  const filter = summaryFilter(period, accountIds, categoryIds);
  const totals = useSummaryTotals({
    filter,
    scope,
    waiting: waitingRanges(period, today),
  });
  const loans = useLoanTotals(scope, loanAsOf(period, today));
  const narrowed = accountIds.length > 0 || categoryIds.length > 0;

  // A person's tap writes both lists, so ids that no longer exist drop out then and not before.
  const write = (accountsNext: readonly AccountId[], categoriesNext: readonly CategoryId[]) => {
    if (readOnly) return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [name, ids] of [
          ['accounts', accountsNext],
          ['categories', categoriesNext],
        ] as const) {
          if (ids.length === 0) next.delete(name);
          else next.set(name, ids.join(','));
        }
        return next;
      },
      { replace: true },
    );
  };

  const main = useMainCurrency();
  const reads = [totals, loans, used, accounts, categories, main];
  const status = foldQueryStatus([...reads, { isError: false, isSuccess: helpRead.ready }]);
  const blocks = summaryBlocks(
    totals.data?.realized ?? [],
    totals.data?.overdue ?? [],
    totals.data?.dueLater ?? [],
    narrowed ? null : (loans.data ?? []),
  );
  const download = useSummaryCsv(blocks, period, scope, narrowed);
  const allCategories = categories.data ?? [];
  const hidden = hiddenCategories(allCategories, helpRead.help, {
    keep: categoryIds,
    filter: true,
  });
  const usedCategories = (used.data ?? (used.isError ? undefined : lastUsed))?.categoryIds ?? [];
  const offered =
    wasAnswered || answered
      ? categoryChips(withoutHidden(allCategories, hidden), usedCategories, categoryIds)
      : [];
  return {
    ready: !cycle.isPending,
    picker,
    data: {
      status,
      retry: () => {
        retryFailed(reads);
      },
      accounts: {
        chips: accountChips(accounts.data ?? [], scope, used.data?.accountIds ?? [], accountIds),
        chosen: accountIds,
        onToggle: (id) => {
          write(toggled(accountIds, id), categoryIds);
        },
        onClear: () => {
          write([], categoryIds);
        },
      },
      categories: {
        chips: offered,
        chosen: categoryIds,
        whileClosed: idsWhileClosed(offered, usedCategories, categoryIds),
        onToggle: (id) => {
          write(accountIds, toggled(categoryIds, id));
        },
        onClear: () => {
          write(accountIds, []);
        },
      },
      mode: session.value.mode,
      onMode: (mode: SummaryMode) => {
        session.update(() => ({ mode }));
      },
      // Only the screen puts the Main Currency first; the CSV file keeps its own order.
      blocks: mainCurrencyFirst(blocks, main.data),
      showNote: period.from === null || isWithin(today, period.from, period.to),
      scope,
      filter: largestFilter(filter, blocks),
      tooLarge: blocksTooLarge(blocks),
      download,
    },
  };
}
