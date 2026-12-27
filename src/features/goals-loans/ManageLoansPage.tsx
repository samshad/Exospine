import type { BookScope } from '@/domain';
import { useRowRun } from '@/shared/hooks/use-row-run';

import { ActiveLoanBody } from './components/ManageLoanRow';
import { ManageTabs } from './components/ManageTabs';
import { ManageView, type ManageTexts } from './components/ManageView';
import { ActiveLoanActions, ArchivedLoanItem } from './ManageLoanRows';
import { useManageLoanBooks, useManageLoans } from './hooks/use-manage-loans';
import { MANAGE_SUBTITLE, MANAGE_TITLE } from './model/goal-text';
import {
  ACTIVE_LOANS_TEXT,
  ARCHIVED_LOANS_TEXT,
  LOAD_FAILED_LOANS_TEXT,
  NEW_LOAN_PATH,
  NEW_LOAN_TEXT,
  NO_LOANS_TEXT,
  noLoansMatchText,
  SEARCH_LOANS_TEXT,
} from './model/loan-text';

const LOAN_MANAGE_TEXTS: ManageTexts = {
  title: MANAGE_TITLE,
  subtitle: MANAGE_SUBTITLE,
  newText: NEW_LOAN_TEXT,
  newTo: NEW_LOAN_PATH,
  loadFailed: LOAD_FAILED_LOANS_TEXT,
  empty: NO_LOANS_TEXT,
  searchLabel: SEARCH_LOANS_TEXT,
  activeTitle: ACTIVE_LOANS_TEXT,
  archivedTitle: ARCHIVED_LOANS_TEXT,
  noMatch: noLoansMatchText,
};

/** Route container for `/plan/loans/manage`: the Loans tab of Manage, following the Book scope. */
export function ManageLoansPage({ scope }: { scope: BookScope }) {
  const books = useManageLoanBooks();
  return (
    <ManageView
      page={useManageLoans(scope)}
      actions={useRowRun()}
      texts={LOAN_MANAGE_TEXTS}
      tabs={<ManageTabs active="loans" />}
      renderBody={(item) => <ActiveLoanBody item={item} books={books} />}
      ActiveActions={ActiveLoanActions}
      ArchivedItem={ArchivedLoanItem}
    />
  );
}
