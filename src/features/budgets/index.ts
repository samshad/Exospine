/**
 * Public API of the `budgets` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

/** Loads the first time the Plan page shows it; render it inside `Suspense` (blank fallback). */
export const PlanBudgetsSection = lazyNamed(
  () => import('./PlanBudgetsSection'),
  'PlanBudgetsSection',
);

/** The Manage budgets page; render it inside `Suspense`. */
export const BudgetsManagePage = lazyNamed(
  () => import('./BudgetsManagePage'),
  'BudgetsManagePage',
);

/** The Overview Budgets card; render it inside `Suspense`. */
export const BudgetsCard = lazyNamed(() => import('./BudgetsCard'), 'BudgetsCard');

/** One Budget's detail; render it inside `Suspense`. */
export const BudgetDetailPage = lazyNamed(() => import('./BudgetDetailPage'), 'BudgetDetailPage');

/** One Budget's Category limits; render it inside `Suspense`. */
export const CategoryLimitsPage = lazyNamed(
  () => import('./CategoryLimitsPage'),
  'CategoryLimitsPage',
);

/** One repeating Budget's History; render it inside `Suspense`. */
export const BudgetHistoryPage = lazyNamed(
  () => import('./BudgetHistoryPage'),
  'BudgetHistoryPage',
);

/** Feature routes. */
export const routes: RouteObject[] = [
  lazyRoute('plan/budgets', BudgetsManagePage),
  lazyRoute('plan/budgets/:budgetId', BudgetDetailPage),
  lazyRoute('plan/budgets/:budgetId/limits', CategoryLimitsPage),
  lazyRoute('plan/budgets/:budgetId/history', BudgetHistoryPage),
];

/** The New / Edit budget dialog. A plain re-export: only the lazy editor page imports it. */
export { BudgetEditor } from './BudgetEditor';
