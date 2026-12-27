import type { RowActions } from '@/shared/lib/row-actions';

import type { ManageLoanItem } from '../model/manage-loans';
import { type LoanRunner, useLoanArchive } from './use-loan-archive';
import { useLoanDelete } from './use-loan-delete';

/** A Manage row's Archive, Unarchive and Delete: the F7 hooks on the page's one runner. */
export function useLoanRowActions(item: ManageLoanItem, runner: LoanRunner) {
  const archive = useLoanArchive(runner, item.loan);
  const remove = useLoanDelete(runner, item.loan, archive);
  const actions: RowActions<ManageLoanItem> = {
    busy: archive.busy,
    canArchive: archive.offered,
    archive: archive.toggle,
    unarchive: archive.toggle,
    remove: remove.run,
  };
  return { actions, archive, remove };
}
