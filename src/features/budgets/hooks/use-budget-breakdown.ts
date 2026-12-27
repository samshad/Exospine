import { totalAmountText, useFormatting } from '@/components/domain';
import { useCategories } from '@/db';
import { useBudget, useBudgetCategoryTotals, useBudgetViewPrefs } from '@/db/budgets';
import { breakdownRows, type Budget, type BudgetPeriod, type TotalAmount } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useEffect, useMemo, useState } from 'react';

import { type BreakdownData, type BreakdownFilter, breakdownCard } from '../model/breakdown-card';

/** Container for the Category breakdown card: counted totals per Category, limits, and the two saved toggles. */
export function useBudgetBreakdown(
  budget: Budget,
  period: BudgetPeriod,
  filter: BreakdownFilter,
): BreakdownData {
  const totals = useBudgetCategoryTotals(budget, period);
  const detail = useBudget(budget.id);
  const categories = useCategories();
  const prefs = useBudgetViewPrefs();
  const { settings, findCurrency } = useFormatting();
  const key = `${budget.id}:${String(period.index)}`;
  const [active, setActive] = useState<{ key: string; slice: string | null }>({
    key,
    slice: null,
  });
  const state = loadState([totals, detail, categories]);

  const card = useMemo(() => {
    if (totals.data === undefined || categories.data === undefined || detail.data === undefined) {
      return null;
    }
    const info = findCurrency(budget.currency);
    const amountText = (amount: TotalAmount) => totalAmountText(amount, info, { settings });
    const breakdown = breakdownRows({
      budget,
      categories: categories.data,
      limits: detail.data?.limits ?? [],
      totals: totals.data,
      showSubcategories: prefs.subcategories === 'subcategories',
      showEmpty: prefs.empty === 'shown',
    });
    return breakdownCard({
      budget,
      breakdown,
      grouping: prefs.subcategories,
      empty: prefs.empty,
      amountText,
    });
  }, [
    budget,
    totals.data,
    categories.data,
    detail.data,
    prefs.subcategories,
    prefs.empty,
    settings,
    findCurrency,
  ]);

  // A picked row that is no longer shown (a toggle hid it) must not keep filtering the list (story 99).
  const { selected, onSelect } = filter;
  const hidden =
    card !== null && selected !== null && !card.rows.some((r) => r.key === selected.rowKey);
  useEffect(() => {
    if (hidden) onSelect(null);
  }, [hidden, onSelect]);

  return {
    ...state,
    card,
    activeKey: active.key === key ? active.slice : null,
    onActive: (index) => {
      setActive({ key, slice: index === null ? null : (card?.slices[index]?.key ?? null) });
    },
    onGrouping: () => {
      if (card !== null) void prefs.set.subcategories(card.groupingToggle.next);
    },
    onEmpty: () => {
      if (card?.emptyToggle) void prefs.set.empty(card.emptyToggle.next);
    },
  };
}
