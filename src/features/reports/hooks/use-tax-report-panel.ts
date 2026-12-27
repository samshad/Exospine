import { useAccounts, useCategories } from '@/db';
import { useBudgets } from '@/db/budgets';
import { type TaxBookPick, taxBookScope } from '@/domain';

import { EMPTY_PANEL_SESSION } from '../model/ledger-data';
import type { TaxReportSession } from '../model/tax-report-data';
import { useReportFiltersPanel } from './use-report-filters-panel';

interface Page {
  readonly session: TaxReportSession;
  readonly update: (change: (before: TaxReportSession) => TaxReportSession) => void;
}

/** The Tax Report's extra filters: the panel, the choices in force and the reads it adds to the page. */
export function useTaxReportPanel(page: Page, pick: TaxBookPick | null) {
  const accounts = useAccounts();
  const categories = useCategories();
  const budgets = useBudgets();
  const panel = useReportFiltersPanel({
    session: page.session,
    update: page.update,
    // Until the Books are read there is no pick; nothing is drawn then.
    scope: taxBookScope(pick ?? 'all'),
    accounts: accounts.data,
    categories: categories.data,
    budgets: budgets.data,
  });
  return {
    ...panel,
    /** For the page's load state and its Retry; the Categories are among the figures' reads. */
    reads: [accounts, budgets],
    clear: () => {
      page.update((before) => ({ ...before, ...EMPTY_PANEL_SESSION, typedMarks: undefined }));
    },
  };
}
