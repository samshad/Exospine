import { DeleteDialog } from '@/components/domain';

import {
  ARCHIVE_LOAN_TEXT,
  ARCHIVE_LOAN_TITLE,
  type ArchiveDialogData,
} from '../model/loan-archive-form';

/** "Archive loan?": the warning first, then "Cancel" and "Archive loan" (03 §2.5.11, story 91). */
export function ArchiveLoanDialog({ data }: { data: ArchiveDialogData }) {
  return (
    <DeleteDialog
      open={data.open}
      title={ARCHIVE_LOAN_TITLE}
      message={data.message}
      subtitle={data.name}
      busy={data.busy}
      onClose={data.onClose}
      actions={[
        { key: 'archive', label: ARCHIVE_LOAN_TEXT, variant: 'default', onSelect: data.onConfirm },
      ]}
    />
  );
}
