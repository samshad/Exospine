import { Button } from '@/components/ui/button';

import { MessageDialog } from './MessageDialog';

interface ConfirmDialogProps {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A destructive confirm: Cancel and a red confirm button. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <MessageDialog
      title={title}
      body={body}
      onDismiss={onCancel}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}

/** "Delete forever?" for one item. The body is non-spec wording. */
export function DeleteForeverDialog({
  itemTitle,
  onConfirm,
  onCancel,
}: {
  itemTitle: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      title="Delete forever?"
      body={`\u201c${itemTitle}\u201d will be deleted from every device. This cannot be undone.`}
      confirmLabel="Delete forever"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/** "Empty Recently Deleted?" for the whole page. The body is non-spec wording. */
export function EmptyNowDialog({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      title="Empty Recently Deleted?"
      body="Everything here will be deleted from every device. This cannot be undone."
      confirmLabel="Empty now"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/**
 * A restore refusal: why the item stays in Recently Deleted, with one OK button (D6), or with
 * "Restore without loan" when the row can come back like that.
 */
export function RefusalDialog({
  title,
  body,
  busy,
  onRestoreWithoutLoan,
  onClose,
}: {
  title: string;
  body: string;
  busy: boolean;
  onRestoreWithoutLoan: (() => void) | undefined;
  onClose: () => void;
}) {
  return (
    <MessageDialog
      title={title}
      body={body}
      onDismiss={onClose}
      footer={
        onRestoreWithoutLoan === undefined ? (
          <Button type="button" onClick={onClose}>
            OK
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={onRestoreWithoutLoan}>
              Restore without loan
            </Button>
          </>
        )
      }
    />
  );
}
