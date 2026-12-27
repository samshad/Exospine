import { totalAmountText, useDeviceToday, useFormatting } from '@/components/domain';
import { useMainCurrency, useWaitingEntries } from '@/db';
import type { BookScope, CivilDate, Entry } from '@/domain';
import { type LoadState, loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import type { ScheduledLookups } from '../model/scheduled-page';
import {
  buildSubscriptionGroups,
  type CurrencyGroup,
  hasDueSeries,
  type MoneyText,
  SERIES_KINDS,
  type SubscriptionsPageData,
} from '../model/subscriptions-page';
import { NOTHING_RECURRING_TEXT } from '../model/subscriptions-texts';
import { useBatchPay } from './use-batch-pay';
import { useCatalogReads } from './use-catalog-reads';
import { useRowResolution } from './use-row-resolution';

/** What `useSubscriptionGroups` reads: the waiting Series by currency, with what the page also needs. */
export interface SubscriptionGroups extends LoadState {
  readonly rows: readonly Entry[];
  readonly groups: readonly CurrencyGroup[];
  readonly lookups: ScheduledLookups;
  readonly today: CivilDate;
}

/** Container: waiting Subscription and Repeating Series of the Book scope, by currency (page and Overview card). */
export function useSubscriptionGroups(scope: BookScope): SubscriptionGroups {
  const today = useDeviceToday();
  const waiting = useWaitingEntries({ scope, dueBy: null, kinds: SERIES_KINDS, accountId: null });
  const catalog = useCatalogReads();
  const main = useMainCurrency();
  const { settings, findCurrency } = useFormatting();
  const rows = useMemo(() => waiting.data ?? [], [waiting.data]);
  const { lookups } = catalog;
  const money = useMemo<MoneyText>(
    () => (amount, currency) => totalAmountText(amount, findCurrency(currency), { settings }),
    [findCurrency, settings],
  );
  const groups = useMemo(
    () => buildSubscriptionGroups(rows, { today, main: main.data ?? null, lookups, money }),
    [rows, today, main.data, lookups, money],
  );
  return { ...loadState([waiting, ...catalog.queries, main]), rows, groups, lookups, today };
}

/** Container for the Subscriptions page: waiting Subscription and Repeating Series of the Book scope. */
export function useSubscriptionsPage(scope: BookScope): SubscriptionsPageData {
  const { rows, groups, lookups, today, status, retry } = useSubscriptionGroups(scope);
  const onResolve = useRowResolution(lookups, today);
  const batch = useBatchPay(rows, lookups, today, { scope, dueBy: today }, SERIES_KINDS);
  return {
    status,
    retry,
    groups,
    books: lookups.books,
    emptyText: NOTHING_RECURRING_TEXT,
    onResolve,
    payAll: batch.run,
    payAllDisabled: batch.pending || !hasDueSeries(groups),
  };
}
