import { AccountDetails, ManageAccountsPage } from '@/features/accounts';
import { BooksPage } from '@/features/books';
import {
  BudgetDetailPage,
  BudgetHistoryPage,
  BudgetsManagePage,
  CategoryLimitsPage,
} from '@/features/budgets';
import { ManageCategoriesPage, SavedTitlesPage } from '@/features/categories';
import { GoalDetailPage, LoanDetailPage, ManageGoalsPage } from '@/features/goals-loans';
import type { ListAddress } from '@/features/entries';
import { AccountLedger, AccountYear } from '@/features/reports';
import {
  CALENDAR_PATH,
  PLAN_PATH,
  scheduledPath,
  SUBSCRIPTIONS_PATH,
} from '@/shared/lib/new-entry-address';
import { Suspense } from 'react';
import { matchPath } from 'react-router';

import { AccountsListPage } from '../pages/AccountsListPage';
import { CustomReportPage } from '../pages/CustomReportPage';
import { SavedReportPage } from '../pages/SavedReportPage';
import { SavedReportsPage } from '../pages/SavedReportsPage';
import { EntriesListPage } from '../pages/EntriesListPage';
import { LoansListPage } from '../pages/LoansListPage';
import { ManageLoansPage } from '../pages/ManageLoansPage';
import { OverviewPage } from '../pages/OverviewPage';
import { ReportsHubPage } from '../pages/ReportsHubPage';
import { SummaryPage } from '../pages/SummaryPage';
import { PlanRoutePage } from './plan-route-page';
import { SettingsHubRoutePage } from './settings-route-page';
import {
  CalendarListPage,
  ScheduledListPage,
  SubscriptionsListPage,
} from '../pages/ScheduledPages';

const lazyPage = (page: React.JSX.Element) => <Suspense fallback={null}>{page}</Suspense>;

type Params = Readonly<Record<string, string | undefined>>;

/** Address patterns that can sit behind a dialog route. Later specs add theirs here. */
interface Background {
  pattern: string;
  render: (params: Params, entries: ListAddress) => React.JSX.Element;
}

const BACKGROUNDS: readonly Background[] = [
  { pattern: '/overview', render: () => <OverviewPage /> },
  { pattern: '/entries', render: (_params, address) => <EntriesListPage address={address} /> },
  { pattern: CALENDAR_PATH, render: (_params, address) => <CalendarListPage address={address} /> },
  {
    pattern: scheduledPath(),
    render: (_params, address) => <ScheduledListPage address={address} />,
  },
  { pattern: SUBSCRIPTIONS_PATH, render: () => <SubscriptionsListPage /> },
  { pattern: PLAN_PATH, render: () => lazyPage(<PlanRoutePage />) },
  { pattern: '/plan/budgets', render: () => lazyPage(<BudgetsManagePage />) },
  {
    pattern: '/plan/budgets/:budgetId',
    render: ({ budgetId }, address) =>
      lazyPage(<BudgetDetailPage budgetId={budgetId ?? ''} search={address.search} />),
  },
  {
    pattern: '/plan/budgets/:budgetId/limits',
    render: ({ budgetId }) => lazyPage(<CategoryLimitsPage budgetId={budgetId ?? ''} />),
  },
  {
    pattern: '/plan/budgets/:budgetId/history',
    render: ({ budgetId }) => lazyPage(<BudgetHistoryPage budgetId={budgetId ?? ''} />),
  },
  { pattern: '/plan/goals', render: () => lazyPage(<ManageGoalsPage />) },
  {
    pattern: '/plan/goals/:goalId',
    render: ({ goalId }) => lazyPage(<GoalDetailPage goalId={goalId ?? ''} />),
  },
  { pattern: '/plan/loans', render: () => <LoansListPage /> },
  { pattern: '/plan/loans/manage', render: () => <ManageLoansPage /> },
  {
    pattern: '/plan/loans/:loanId',
    render: ({ loanId }) => lazyPage(<LoanDetailPage loanId={loanId ?? ''} />),
  },
  {
    pattern: '/reports/tax',
    render: (_params, address) => lazyPage(<ReportsHubPage tab="tax" address={address} />),
  },
  {
    pattern: '/reports/monthly-ledger',
    render: (_params, address) =>
      lazyPage(<ReportsHubPage tab="monthly-ledger" address={address} />),
  },
  // A page state stored before the ledger had its own address.
  {
    pattern: '/reports',
    render: (_params, address) =>
      lazyPage(<ReportsHubPage tab="monthly-ledger" address={address} />),
  },
  {
    pattern: '/reports/account-year',
    render: (_params, address) => lazyPage(<ReportsHubPage tab="account-year" address={address} />),
  },
  {
    pattern: '/reports/category',
    render: (_params, address) => lazyPage(<ReportsHubPage tab="category" address={address} />),
  },
  {
    pattern: '/accounts/:accountId/year-ledger',
    render: ({ accountId }, address) =>
      lazyPage(<AccountYear accountId={accountId ?? ''} standalone address={address} />),
  },
  {
    pattern: '/reports/summary',
    render: (_params, address) => lazyPage(<SummaryPage address={address} />),
  },
  {
    pattern: '/reports/custom',
    render: (_params, address) => lazyPage(<CustomReportPage address={address} />),
  },
  {
    pattern: '/reports/custom/:savedReportId',
    render: ({ savedReportId }, address) =>
      lazyPage(<SavedReportPage savedReportId={savedReportId ?? ''} address={address} />),
  },
  { pattern: '/reports/saved', render: () => lazyPage(<SavedReportsPage />) },
  {
    pattern: '/reports/ledger/:accountId',
    render: ({ accountId }, address) =>
      lazyPage(<AccountLedger accountId={accountId ?? ''} address={address} />),
  },
  { pattern: '/accounts', render: () => <AccountsListPage /> },
  { pattern: '/accounts/manage', render: () => <ManageAccountsPage background /> },
  { pattern: '/settings', render: () => lazyPage(<SettingsHubRoutePage />) },
  { pattern: '/settings/categories', render: () => <ManageCategoriesPage background /> },
  { pattern: '/settings/books', render: () => <BooksPage /> },
  { pattern: '/settings/saved-titles', render: () => <SavedTitlesPage /> },
  {
    pattern: '/accounts/:accountId',
    render: ({ accountId }, address) => (
      <AccountDetails accountId={accountId ?? ''} search={address.search} />
    ),
  },
];

/** The page behind a dialog. `backgroundKey` is that page's history key (it finds the list's session part). */
export function BackgroundPage({
  path,
  backgroundKey = null,
}: {
  path: string;
  backgroundKey?: string | null;
}) {
  const [pathname = path, query = ''] = path.split('?');
  const address: ListAddress = { search: query === '' ? '' : `?${query}`, key: backgroundKey };
  for (const { pattern, render } of BACKGROUNDS) {
    const match = matchPath({ path: pattern, end: true }, pathname);
    if (match !== null) return render(match.params, address);
  }
  return <EntriesListPage address={address} />;
}
