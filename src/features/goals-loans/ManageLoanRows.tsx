import { ActiveRowActions } from '@/components/domain';

import { ArchivedItemRow } from './components/ManageItemRow';
import { LoanActionDialogs } from './components/LoanActionDialogs';
import { SettledBadge } from './components/SettledBadge';
import { useLoanRowActions } from './hooks/use-loan-row-actions';
import type { LoanRunner } from './hooks/use-loan-archive';
import { ARCHIVE_LOAN_TEXT } from './model/loan-archive-form';
import { DELETE_LOAN_TEXT, loanEditPath } from './model/loan-text';
import type { ManageLoanItem } from './model/manage-loans';

interface RowProps {
  item: ManageLoanItem;
  actions: LoanRunner;
}

/** The Archive and Delete icons of an active Loan row; Archive opens the F7 dialog. */
export function ActiveLoanActions({ item, actions: runner }: RowProps) {
  const { actions, archive, remove } = useLoanRowActions(item, runner);
  return (
    <>
      <ActiveRowActions
        item={item}
        actions={actions}
        archiveLabel={ARCHIVE_LOAN_TEXT}
        deleteLabel={DELETE_LOAN_TEXT}
      />
      <LoanActionDialogs archive={archive} remove={remove} />
    </>
  );
}

/** An archived Loan row: the name (opening the editor), the "Settled" badge, "Unarchive" (the F7 restore) and the delete icon. */
export function ArchivedLoanItem({ item, actions: runner }: RowProps) {
  const { actions, archive, remove } = useLoanRowActions(item, runner);
  return (
    <>
      <ArchivedItemRow
        item={item}
        actions={actions}
        to={loanEditPath(item.id)}
        deleteLabel={DELETE_LOAN_TEXT}
        badge={<SettledBadge settled={item.settled} />}
      />
      <LoanActionDialogs archive={archive} remove={remove} />
    </>
  );
}
