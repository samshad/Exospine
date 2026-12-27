import {
  useAccounts,
  useAccountSummaries,
  useBooks,
  useCategories,
  useHasAnyEntries,
  useMainCurrency,
  useMonthTotals,
  useRecentEntries,
} from '@/db';
import { addMonths, type Book, type BookScope, type CivilDate, periodOf } from '@/domain';
import { useDeviceClock } from '@/components/domain';
import { timeZoneName } from '@/shared/lib/device-clock';
import { type LoadStatus, loadState } from '@/shared/lib/load-status';

import { headerDateText, overviewCards, type OverviewCards, scopeLine } from '../model/header';
import type { BalancesData } from '../model/balances';
import { overviewTooLarge } from '../model/too-large';
import { useBalances } from './use-balances';
import { type CashFlowData, useCashFlow } from './use-cash-flow';

export interface OverviewScreenData {
  readonly books: readonly Book[] | undefined;
  /** Start of the Recent Activity window: today minus two months. */
  readonly from: CivilDate;
  readonly cards: OverviewCards;
  /** One status for every read the Overview makes. */
  readonly status: LoadStatus;
  /** Reads again each query that failed. */
  readonly retry: () => void;
  /** True when a Balance tile or a cash-flow figure is too large to show. */
  readonly tooLarge: boolean;
  /** Built once here; null until Accounts and balances have loaded. */
  readonly balances: BalancesData | null;
  readonly cashFlow: CashFlowData;
  readonly header: { readonly dateText: string; readonly scopeLine: string | null };
}

/** Container for the Overview page: today, Books and whether the Ledger has any Entry. */
export function useOverviewScreen(scope: BookScope): OverviewScreenData {
  const { today, timeZone } = useDeviceClock();
  const booksQuery = useBooks();
  const hasAnyQuery = useHasAnyEntries();
  const books = booksQuery.data;
  const hasAny = hasAnyQuery.data;
  const { from, to } = periodOf('month', today);
  const monthRange = { from: from ?? today, to: to ?? today };
  const recentFrom = addMonths(today, -2);
  const balances = useBalances(scope, books ?? []);
  const cashFlow = useCashFlow(scope, monthRange);
  const queries = [
    booksQuery,
    hasAnyQuery,
    useAccounts(),
    useAccountSummaries(),
    useMainCurrency(),
    useMonthTotals(monthRange, scope),
    useRecentEntries(recentFrom, scope),
    useCategories(),
    // The day read only counts while Daily shows, so a disabled read never holds the page loading.
    ...(cashFlow.view === 'daily' ? [cashFlow.daily.query] : []),
  ];
  return {
    ...loadState(queries),
    books,
    from: recentFrom,
    balances,
    cashFlow,
    tooLarge: overviewTooLarge(balances, cashFlow.rows),
    cards: overviewCards(books === undefined ? undefined : hasAny),
    header: {
      dateText: headerDateText(today, timeZoneName(timeZone, today)),
      scopeLine: books === undefined ? null : scopeLine(scope, books),
    },
  };
}
