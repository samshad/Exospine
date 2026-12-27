import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';
import { createElement } from 'react';
import { Navigate, type RouteObject } from 'react-router';

import { routes as accountsRoutes } from '@/features/accounts';
import { routes as booksRoutes } from '@/features/books';
import { routes as budgetsRoutes } from '@/features/budgets';
import { routes as categoriesRoutes } from '@/features/categories';
import { LoanDetailPage, routes as goalsLoansRoutes } from '@/features/goals-loans';
import { routes as recentlyDeletedRoutes } from '@/features/recently-deleted';
import { routes as reportsRoutes } from '@/features/reports';
import { routes as settingsRoutes } from '@/features/settings';

import { AppShell } from '../layouts/AppShell';
import { AccountEditorPage } from '../pages/AccountEditorPage';
import { AccountsListPage } from '../pages/AccountsListPage';
import { CustomReportPage } from '../pages/CustomReportPage';
import { SavedReportPage } from '../pages/SavedReportPage';
import { SavedReportsPage } from '../pages/SavedReportsPage';
import { EntriesListPage } from '../pages/EntriesListPage';
import { EntryEditorPage } from '../pages/EntryEditorPage';
import { LoansListPage } from '../pages/LoansListPage';
import { ManageLoansPage } from '../pages/ManageLoansPage';
import {
  CalendarListPage,
  ScheduledListPage,
  SubscriptionsListPage,
} from '../pages/ScheduledPages';
import { RouteAppErrorPage } from '../pages/AppErrorPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { OverviewPage } from '../pages/OverviewPage';
import { PageErrorPage } from '../pages/PageErrorPage';
import { ReportsHubPage } from '../pages/ReportsHubPage';
import { ReviewOnboardingPage } from '../pages/ReviewOnboardingPage';
import { SummaryPage } from '../pages/SummaryPage';
import { WorkspacePlaceholderPage } from '../pages/WorkspacePlaceholderPage';
import { FirstRunGate } from './FirstRunGate';
import { PlanRoutePage } from './plan-route-page';
import { SettingsHubRoutePage } from './settings-route-page';
import { VISIBLE_WORKSPACES } from './workspaces';

const DataBackupPage = lazyNamed(() => import('../pages/DataBackupPage'), 'DataBackupPage');
const CategoryEditorPage = lazyNamed(
  () => import('../pages/CategoryEditorPage'),
  'CategoryEditorPage',
);
const BudgetEditorPage = lazyNamed(() => import('../pages/BudgetEditorPage'), 'BudgetEditorPage');
const GoalEditorPage = lazyNamed(() => import('../pages/GoalEditorPage'), 'GoalEditorPage');
const LoanEditorPage = lazyNamed(() => import('../pages/LoanEditorPage'), 'LoanEditorPage');
const BookEditorPage = lazyNamed(() => import('../pages/BookEditorPage'), 'BookEditorPage');
const TaxRateEditorPage = lazyNamed(
  () => import('../pages/TaxRateEditorPage'),
  'TaxRateEditorPage',
);
const SavedTitleEditorPage = lazyNamed(
  () => import('../pages/SavedTitleEditorPage'),
  'SavedTitleEditorPage',
);

const featureRoutes: RouteObject[] = [
  { path: 'overview', Component: OverviewPage },
  { path: 'entries', Component: EntriesListPage },
  { path: 'reports/tax', Component: ReportsHubPage },
  { path: 'reports/monthly-ledger', Component: ReportsHubPage },
  { path: 'reports/account-year', Component: ReportsHubPage },
  { path: 'reports/category', Component: ReportsHubPage },
  { path: 'reports/summary', Component: SummaryPage },
  { path: 'reports/custom', Component: CustomReportPage },
  { path: 'reports/custom/:savedReportId', Component: SavedReportPage },
  { path: 'reports/saved', Component: SavedReportsPage },
  ...reportsRoutes,
  ...accountsRoutes,
  ...categoriesRoutes,
  ...booksRoutes,
  ...budgetsRoutes,
  ...goalsLoansRoutes,
  // Loans: the list, then Manage, then the Loan page (the static `manage` outranks `:loanId`).
  { path: 'plan/loans', Component: LoansListPage },
  { path: 'plan/loans/manage', Component: ManageLoansPage },
  lazyRoute('plan/loans/:loanId', LoanDetailPage),
  ...recentlyDeletedRoutes,
  // Static paths outrank `entries/:entryId`, so these never open the editor.
  { path: 'entries/calendar', Component: CalendarListPage },
  { path: 'entries/scheduled', Component: ScheduledListPage },
  { path: 'entries/subscriptions', Component: SubscriptionsListPage },
  lazyRoute('plan', PlanRoutePage),
  lazyRoute('plan/budgets/new', BudgetEditorPage),
  lazyRoute('plan/budgets/:budgetId/edit', BudgetEditorPage),
  lazyRoute('plan/goals/new', GoalEditorPage),
  lazyRoute('plan/goals/:goalId/edit', GoalEditorPage),
  lazyRoute('plan/loans/new', LoanEditorPage),
  lazyRoute('plan/loans/:loanId/edit', LoanEditorPage),
  lazyRoute('settings', SettingsHubRoutePage),
  lazyRoute('settings/data-backup', DataBackupPage),
  ...settingsRoutes,
  { path: 'accounts', Component: AccountsListPage },
  { path: 'accounts/new', Component: AccountEditorPage },
  { path: 'accounts/:accountId/edit', Component: AccountEditorPage },
  lazyRoute('settings/categories/new', CategoryEditorPage),
  lazyRoute('settings/categories/:categoryId', CategoryEditorPage),
  lazyRoute('settings/books/new', BookEditorPage),
  lazyRoute('settings/books/:bookId', BookEditorPage),
  lazyRoute('settings/saved-titles/new', SavedTitleEditorPage),
  lazyRoute('settings/saved-titles/:savedTitleId', SavedTitleEditorPage),
  lazyRoute('settings/tax-rates/new', TaxRateEditorPage),
  lazyRoute('settings/tax-rates/:taxRateId', TaxRateEditorPage),
];
const featurePaths = new Set(featureRoutes.map((route) => route.path));

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: FirstRunGate,
    ErrorBoundary: RouteAppErrorPage,
    children: [
      { path: 'onboarding', Component: ReviewOnboardingPage },
      {
        Component: AppShell,
        children: [
          {
            ErrorBoundary: PageErrorPage,
            children: [
              {
                index: true,
                element: createElement(Navigate, { to: '/overview', replace: true }),
              },
              ...featureRoutes,
              { path: 'entries/new', Component: EntryEditorPage },
              { path: 'entries/:entryId', Component: EntryEditorPage },
              ...VISIBLE_WORKSPACES.filter(
                (workspace) => !featurePaths.has(workspace.path.slice(1)),
              ).map((workspace): RouteObject => ({
                path: workspace.path,
                Component: WorkspacePlaceholderPage,
              })),
              { path: '*', Component: NotFoundPage },
            ],
          },
        ],
      },
    ],
  },
];
