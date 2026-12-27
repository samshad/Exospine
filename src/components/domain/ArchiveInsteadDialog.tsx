import type { ArchiveInsteadDialogData } from '@/shared/lib/archive-instead';

import { DeleteDialog } from './DeleteDialog';
import { archiveInsteadActions } from './delete-undo';

/** Why a Book or Category can't be deleted, with Cancel and (while it is live) "Archive instead". */
export function ArchiveInsteadDialog({
  dialog,
  busy,
}: {
  dialog: ArchiveInsteadDialogData;
  busy: boolean;
}) {
  return (
    <DeleteDialog
      open={dialog.open}
      title={dialog.title}
      message={dialog.message}
      busy={busy}
      onClose={dialog.onClose}
      actions={archiveInsteadActions(
        dialog.canArchiveInstead,
        dialog.onArchiveInstead,
        dialog.onMergeInto,
      )}
    />
  );
}
