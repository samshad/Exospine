import { useDeviceToday, useFormatting } from '@/components/domain';
import { useAccounts, useBooks, useCategories } from '@/db';
import {
  useBudgets,
  useBudgetTotalDisplay,
  useBudgetTotals,
  useCountedEntries,
} from '@/db/budgets';
import { type Budget, parseBudgetId } from '@/domain';
import { loadState, type Lookup, readLookup } from '@/shared/lib/load-status';
import { nextPageLoader } from '@/shared/lib/next-page';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import {
  detailBody,
  periodOffsetOf,
  rangeText,
  shownPeriod,
  showAllPath,
  stepperOf,
} from '../model/budget-detail-data';
import { countedDays } from '../model/budget-detail-days';
import { useBreakdownSlice } from './use-breakdown-slice';

/** The first Entries shown; more load as the list is scrolled (plan §9, 9). */
export const COUNTED_PAGE = 50;

export type BudgetLookup = Lookup<'budget', Budget>;

/** Finds the Budget named in the address; a bad or removed one is "not found". */
export function useBudgetLookup(rawId: string): BudgetLookup {
  const parsed = parseBudgetId(rawId);
  const query = useBudgets();
  if (!parsed.ok) return { status: 'not-found' };
  const read = readLookup(query);
  if (read.status !== 'read') return read;
  const budget = read.data.find((candidate) => candidate.id === parsed.value);
  return budget === undefined ? { status: 'not-found' } : { status: 'found', budget };
}

/** Container for one Budget's detail: its period, totals, hero, stepper and counted Entries. */
export function useBudgetDetail(budget: Budget, search?: string) {
  const location = useLocation();
  const navigate = useNavigate();
  const today = useDeviceToday();
  const { settings } = useFormatting();
  const [display, setDisplay] = useBudgetTotalDisplay();
  const offset = periodOffsetOf(search ?? location.search);
  const shown = shownPeriod(budget, today, offset ?? 0);
  // Hooks stay unconditional: a Budget with no period reads a harmless one and shows nothing.
  const period = shown.period ?? { index: 0, from: budget.startDate, to: budget.startDate };
  const key = `${budget.id}:${String(period.index)}`;
  const filter = useBreakdownSlice(key);
  const totals = useBudgetTotals(budget, period);
  const counted = useCountedEntries(budget, period, filter.selected?.slice ?? null);
  const categories = useCategories();
  const books = useBooks();
  const accounts = useAccounts();
  // A new filter reads the list again: the hero and cards stay while only the list is pending.
  const listPending = counted.isPending && filter.selected !== null;
  const state = loadState([totals, ...(listPending ? [] : [counted]), categories, books, accounts]);

  const pageKey = `${key}:${filter.selected?.rowKey ?? ''}`;
  const [visible, setVisible] = useState({ key: pageKey, count: COUNTED_PAGE });
  const count = visible.key === pageKey ? visible.count : COUNTED_PAGE;
  const loaded = useMemo(
    () => counted.data?.pages.flatMap((page) => page.entries) ?? [],
    [counted.data],
  );
  const days = useMemo(
    () => countedDays(loaded.slice(0, count), accounts.data ?? [], categories.data ?? [], today),
    [loaded, count, accounts.data, categories.data, today],
  );

  const loadNextPage = nextPageLoader(counted);
  const ready = state.status === 'ready' && shown.period !== null;
  const body =
    ready && totals.data !== undefined
      ? detailBody({
          budget,
          period,
          today,
          totals: totals.data,
          display,
          precision: settings.percentPrecision,
        })
      : null;
  return {
    ...state,
    period: shown.period,
    filter,
    filtered: filter.selected !== null,
    listPending,
    onShowAll: () => {
      filter.onSelect(null);
    },
    body,
    stepper: offset === null ? null : stepperOf(budget, shown, today),
    rangeLabel: shown.period === null ? null : rangeText(shown.period),
    showAllTo: shown.period === null ? null : showAllPath(budget, shown.period),
    days,
    books: books.data ?? [],
    hasMore: count < loaded.length || counted.hasNextPage,
    // Show what is loaded first.
    onMore: () => {
      if (count < loaded.length) setVisible({ key: pageKey, count: count + COUNTED_PAGE });
      else loadNextPage();
    },
    onStep: (delta: 1 | -1) => {
      void navigate({ search: `?period=${String(shown.offset + delta)}` }, { replace: true });
    },
    onToggle: () => {
      if (body !== null) void setDisplay(body.hero.toggleTo);
    },
  };
}
