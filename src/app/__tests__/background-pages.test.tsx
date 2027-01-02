// Every page is known behind a dialog: an unknown address would silently draw the Entries list (#696).
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { testAccount, accountStatement } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { loanStatement, testLoan } from '@/db/testing';
import {
  type AccountId,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { isValidElement } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';

import { routes } from '../router/routes';
import { ONBOARDED, renderApp } from './helpers/render-app';

/** Addresses that open an editor dialog. A page not named here is checked. */
const EDITORS: readonly string[] = [
  '/accounts/new',
  '/accounts/:accountId/edit',
  '/entries/new',
  '/entries/:entryId',
  '/plan/budgets/new',
  '/plan/budgets/:budgetId/edit',
  '/plan/goals/new',
  '/plan/goals/:goalId/edit',
  '/plan/loans/new',
  '/plan/loans/:loanId/edit',
  '/settings/categories/new',
  '/settings/categories/:categoryId',
  '/settings/books/new',
  '/settings/books/:bookId',
  '/settings/saved-titles/new',
  '/settings/saved-titles/:savedTitleId',
  '/settings/tax-rates/new',
  '/settings/tax-rates/:taxRateId',
];

/** Pages that need no background. */
const EXCEPTIONS: readonly string[] = [
  // None of these links to an editor dialog.
  '/settings/data-backup',
  '/settings/data-backup/import',
  '/settings/categories/suggested',
  '/settings/formatting',
  '/settings/recently-deleted',
  // First run and the app's "not found".
  '/onboarding',
  '/*',
];

/**
 * The page addresses of a route table: no pathless layouts and no redirects. A parent with a path of
 * its own counts too (all but the root), so that no page hides behind its children.
 */
function addresses(table: readonly RouteObject[], base = ''): string[] {
  return table.flatMap((route) => {
    const full = route.path ? `${base}/${route.path}`.replace(/\/+/g, '/') : base || '/';
    if (route.children) {
      const own = route.path && full !== '/' ? [full] : [];
      return [...own, ...addresses(route.children, full)];
    }
    const redirects = isValidElement(route.element) && route.element.type === Navigate;
    return (route.path || route.index) && !redirects ? [full] : [];
  });
}

const PAGES = [...new Set(addresses(routes))];
const CHECKED = PAGES.filter(
  (page) => page !== '/entries' && !EDITORS.includes(page) && !EXCEPTIONS.includes(page),
);

/** Sample ids with a seeded row; any other param gets an id that has none. */
const IDS: Record<string, string> = {
  accountId: 'a',
  budgetId: 'budget-1',
  goalId: 'goal-1',
  loanId: 'loan-1',
  savedReportId: 'saved-1',
};

const fill = (page: string) =>
  page.replace(/:(\w+)/g, (_, name: string) => IDS[name] ?? 'sample-id');

const SEED = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'a' as AccountId, name: 'Alpha', sortOrder: 1 })),
  budgetStatement(testBudget()),
  goalStatement(testGoal()),
  loanStatement(testLoan()),
  ...createSavedReportStatements(
    {
      id: 'saved-1' as SavedReportId,
      name: 'Saved sample',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: EMPTY_REPORT_FILTER,
        view: DEFAULT_VIEW_SETTINGS,
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  ),
];

/** The level 1 headings of the page, leaving out any dialog over it. */
const pageHeadings = () =>
  screen
    .queryAllByRole('heading', { level: 1, hidden: true })
    .filter((heading) => heading.closest('[role="dialog"]') === null)
    .map((heading) => heading.textContent);

const NOT_FOUND = 'Page not found';
const CRASHED = ['Something went wrong.', 'Something went wrong on this page.'];

/** Opens an address by itself and waits for the page's one heading. */
async function openAlone(address: string): Promise<string> {
  const { router } = renderApp({ path: address, seed: SEED });
  await waitFor(() => {
    expect(pageHeadings()).toHaveLength(1);
  });
  // A page may move on to its own first tab (`/reports`), never somewhere else.
  expect(`${router.state.location.pathname}/`.startsWith(`${address}/`)).toBe(true);
  const [heading = ''] = pageHeadings();
  return heading;
}

async function openDialogOver(address: string) {
  // Start elsewhere, so the page left behind cannot pass for the one under the dialog.
  const start = address === '/overview' ? '/accounts' : '/overview';
  const { router } = renderApp({ path: start, seed: SEED });
  await waitFor(() => {
    expect(pageHeadings()).toHaveLength(1);
  });
  await act(async () => {
    await router.navigate('/entries/new', { state: { background: address } });
  });
  await screen.findByRole('dialog');
}

describe('pages behind a dialog', () => {
  it('finds pages in the route table, and every named one is still there', () => {
    expect(CHECKED.length).toBeGreaterThan(20);
    expect(PAGES).toEqual(expect.arrayContaining(['/entries', ...EDITORS, ...EXCEPTIONS]));
  });

  it('knows the heading of the app "not found" page', async () => {
    expect(await openAlone('/no-such-page')).toBe(NOT_FOUND);
  });

  it.each(EDITORS)('opens %s as a dialog', async (editor) => {
    renderApp({ path: fill(editor), seed: SEED });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('shows the Entries list behind a dialog for /entries', async () => {
    await openDialogOver('/entries');
    await waitFor(() => {
      expect(pageHeadings()).toEqual(['Entries']);
    });
  });

  it.each(CHECKED)('draws %s behind a dialog, not the Entries list', async (page) => {
    const address = fill(page);
    const heading = await openAlone(address);
    expect([NOT_FOUND, ...CRASHED]).not.toContain(heading);
    cleanup();

    await openDialogOver(address);
    await waitFor(() => {
      expect([[heading], ['Entries']]).toContainEqual(pageHeadings());
    });
    expect(pageHeadings(), `${page} falls back to the Entries list`).not.toContain('Entries');
    await waitFor(() => {
      expect(pageHeadings()).toEqual([heading]);
    });
  });
});
