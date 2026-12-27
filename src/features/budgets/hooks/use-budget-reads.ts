import { useDeviceToday, useFormatting } from '@/components/domain';
import { useBooks } from '@/db';
import { useBudgets, useBudgetTotalDisplay } from '@/db/budgets';
import type { BookScope } from '@/domain';
import { useMemo } from 'react';

import { budgetsInScope } from '../model/plan-budgets';

/** What Plan's Budgets section and the Overview card both read: Budgets in scope, Books, today and how to show totals. */
export function useBudgetReads(scope: BookScope) {
  const budgets = useBudgets();
  const books = useBooks();
  const today = useDeviceToday();
  const [display] = useBudgetTotalDisplay();
  const { settings } = useFormatting();
  const inScope = useMemo(() => budgetsInScope(budgets.data ?? [], scope), [budgets.data, scope]);
  return { budgets, books, today, display, precision: settings.percentPrecision, inScope };
}
