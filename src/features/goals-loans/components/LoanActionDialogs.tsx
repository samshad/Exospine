import { ArchiveInsteadDialog } from '@/components/domain';

import type { LoanArchiveData } from '../model/loan-archive-form';
import type { LoanDeleteData } from '../model/loan-delete-text';
import { ArchiveLoanDialog } from './ArchiveLoanDialog';
import { RestorePlanDialog } from './RestorePlanDialog';

/** The Loan's Archive, Restore and "Can't delete" dialogs; they open over the editor or the page. */
export function LoanActionDialogs({
  archive,
  remove,
}: {
  archive: LoanArchiveData;
  remove: LoanDeleteData;
}) {
  return (
    <>
      <ArchiveLoanDialog data={archive.archive} />
      <RestorePlanDialog data={archive.restore} />
      <ArchiveInsteadDialog dialog={remove.cantDelete} busy={archive.busy} />
    </>
  );
}
