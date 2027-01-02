import { useEffect, useRef } from 'react';

import { DeleteDialog } from '@/components/domain';
import { openQuestion } from '@/shared/lib/open-question';

/** Confirmation dialog before removing a stored Attachment on Save. */
export function RemoveAttachmentDialog({
  fileName,
  onCancel,
  onConfirm,
}: {
  /** The name of the stored Attachment pending removal; null while closed. */
  fileName: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const open = fileName !== null;
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    if (!open) return;
    return openQuestion(() => {
      onCancelRef.current();
    });
  }, [open]);

  if (fileName === null) return null;

  return (
    <DeleteDialog
      open
      title="Remove attachment?"
      message={`Remove "${fileName}" from this entry? The file stays in Drive.`}
      cancelLabel="Cancel"
      closeOnOutsidePress={false}
      pressGuard
      onClose={onCancel}
      actions={[{ key: 'remove', label: 'Remove', variant: 'destructive', onSelect: onConfirm }]}
    />
  );
}
