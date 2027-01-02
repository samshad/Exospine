import { DeleteDialog } from '@/components/domain';

import { useOpenQuestion } from './use-open-question';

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
  useOpenQuestion(fileName !== null, onCancel);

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
