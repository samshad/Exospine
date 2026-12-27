/**
 * Public API of the `goals-loans` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

/** Loads the first time the Plan page shows it; render it inside `Suspense` (blank fallback). */
export const PlanGoalsSection = lazyNamed(() => import('./PlanGoalsSection'), 'PlanGoalsSection');

/** The Loans section of the Plan page (takes `{ scope }`); render it inside `Suspense`. */
export const PlanLoansSection = lazyNamed(() => import('./PlanLoansSection'), 'PlanLoansSection');

/** The Overview Goals & Loans card; render it inside `Suspense`. */
export const GoalsLoansCard = lazyNamed(() => import('./GoalsLoansCard'), 'GoalsLoansCard');

/** The notices on Overview about Installments whose Loan does not exist; render it inside `Suspense`. */
export const LostLoansNotice = lazyNamed(() => import('./LostLoansNotice'), 'LostLoansNotice');

/** The Loans list page (takes `{ scope }`); the app wraps it with the Book scope. */
export const LoansListPage = lazyNamed(() => import('./LoansListPage'), 'LoansListPage');

/** The Loan page; render it inside `Suspense`. */
export const LoanDetailPage = lazyNamed(() => import('./LoanDetailPage'), 'LoanDetailPage');

/** The Manage goals page; render it inside `Suspense`. */
export const ManageGoalsPage = lazyNamed(() => import('./ManageGoalsPage'), 'ManageGoalsPage');

/** The Manage loans page (takes `{ scope }`); the app wraps it with the Book scope. */
export const ManageLoansPage = lazyNamed(() => import('./ManageLoansPage'), 'ManageLoansPage');

/** The Goal page; render it inside `Suspense`. */
export const GoalDetailPage = lazyNamed(() => import('./GoalDetailPage'), 'GoalDetailPage');

/** Feature routes. */
export const routes: RouteObject[] = [
  lazyRoute('plan/goals', ManageGoalsPage),
  lazyRoute('plan/goals/:goalId', GoalDetailPage),
];

/** The Loan editor, rendered inside the app's modal page (plan §2 F3). */
export { LoanEditor } from './LoanEditor';

/** The Goal editor, rendered inside the app's modal page (plan §2 F3). */
export { GoalEditor } from './GoalEditor';
