import { totalAmountText, useDeviceToday, useFormatting } from '@/components/domain';
import { useBudget, useBudgetDayTotals, useWatchedCategories } from '@/db/budgets';
import { useCategories, useCategoryHelp } from '@/db';
import {
  type Budget,
  type Category,
  type CategoryId,
  hiddenCategories,
  type PeriodRow,
  periodRows,
  watchedIn,
  withoutHidden,
} from '@/domain';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useMemo, useState } from 'react';

import { saveFailedText } from '../model/budget-messages';
import { pickedCategories } from '../model/budget-scope';
import {
  type WatchData,
  type WatchedLine,
  watchedRows,
  watchOptions,
  watchSearchList,
} from '../model/watch-categories';

const NO_CATEGORIES: readonly Category[] = [];

interface Folded {
  readonly inputs: readonly unknown[];
  readonly lines: readonly WatchedLine[];
}

const sameInputs = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((value, at) => value === b[at]);

/**
 * Container for the watched Categories of a Budget: the saved choice (dead and out-of-scope ids
 * dropped), the dialog, and each Category's own day totals folded into the periods listed. The dialog
 * opens once it is known whether it offers Business Costs.
 */
export function useWatchData(budget: Budget, rows: readonly PeriodRow[]): WatchData {
  const today = useDeviceToday();
  const categories = useCategories().data ?? NO_CATEGORIES;
  const [saved, setSaved] = useWatchedCategories(budget.id);
  const watched = useMemo(() => watchedIn(saved, categories, budget), [saved, categories, budget]);
  const [asked, setOpen] = useState(false);
  const { ready, help } = useCategoryHelp(today, asked);
  const limits = useBudget(budget.id);
  // `isFetched` stays true while a failed read runs again, so an open dialog stays open.
  const open = asked && ready && limits.isFetched;
  const options = useMemo(() => {
    const limited = limits.data?.limits.map((limit) => limit.categoryId) ?? [];
    const hidden = hiddenCategories(categories, help, {
      keep: [...pickedCategories(budget), ...watched, ...limited],
      filter: true,
    });
    return watchOptions(budget, withoutHidden(categories, hidden), watched);
  }, [budget, categories, watched, help, limits.data]);
  const searchList = useMemo(() => watchSearchList(options, categories), [options, categories]);

  const oldest = rows[rows.length - 1];
  const newest = rows[0];
  const span = {
    from: oldest?.period.from ?? budget.startDate,
    to: newest?.period.to ?? budget.startDate,
  };
  const results = useBudgetDayTotals(
    budget,
    watched.map((category) => ({ window: span, slice: { category, sub: 'all' } })),
  );
  const inputs = [rows, today, categories, watched, ...results.map((result) => result.data)];
  const [folded, setFolded] = useState<Folded>({ inputs: [], lines: [] });
  let current = folded;
  if (!sameInputs(folded.inputs, inputs)) {
    const periods = rows.map((row) => row.period);
    const lines = watched.flatMap((id, at): WatchedLine[] => {
      const days = results[at]?.data;
      const category = categories.find((c) => c.id === id);
      if (days === undefined || category === undefined) return [];
      return [{ category, rows: periodRows({ budget, periods, days, today }) }];
    });
    current = { inputs, lines };
    setFolded(current);
  }
  const { settings, findCurrency } = useFormatting();
  const info = findCurrency(budget.currency);
  const cardRows = watchedRows(budget, current.lines, (amount) =>
    totalAmountText(amount, info, { settings }),
  );
  return {
    count: watched.length,
    lines: current.lines,
    cardRows,
    options,
    searchList,
    watched,
    open,
    setOpen,
    save: (ids: readonly CategoryId[]) => {
      setSaved(ids).catch((error: unknown) => {
        toastIfNotKept(error, saveFailedText(budget.name));
      });
    },
  };
}
