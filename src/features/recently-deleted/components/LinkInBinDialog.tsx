import { Button } from '@/components/ui/button';

import { badgeFor } from '../model/deleted-groups';
import type { LinkNoun } from '../model/restore-messages';
import { MessageDialog } from './MessageDialog';

interface LinkInBinDialogProps {
  /** Which kind of linked item is in the bin. */
  noun: LinkNoun;
  name: string;
  busy: boolean;
  onRestoreBoth: () => void;
  onRestoreWithout: () => void;
  onCancel: () => void;
}

/** "Budget/Goal/Loan is in Recently Deleted": restore the Entry with it, or without a link (plan §10 items 3 and 23). Render only while open. */
export function LinkInBinDialog({
  noun,
  name,
  busy,
  onRestoreBoth,
  onRestoreWithout,
  onCancel,
}: LinkInBinDialogProps) {
  return (
    <MessageDialog
      title={`${badgeFor(noun)} is in Recently Deleted`}
      body={`${name} is in Recently Deleted. Restore it too, or restore this entry without a ${noun}.`}
      onDismiss={onCancel}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onRestoreWithout}>
            Restore without {noun}
          </Button>
          <Button type="button" disabled={busy} onClick={onRestoreBoth}>
            Restore both
          </Button>
        </>
      }
    />
  );
}
