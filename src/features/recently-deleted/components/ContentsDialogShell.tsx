import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** Below 640px the buttons stack with 44px targets, as in the other delete dialogs. */
const BUTTON_CLASS = 'min-h-[44px] sm:min-h-0';

interface ContentsDialogShellProps {
  title: ReactNode;
  description: string;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
  /** The `<li>` rows of what the item holds. */
  children: ReactNode;
}

/** The frame of a contents dialog: title, one line of text, the contained rows, Cancel and Restore (03 §2.7.6). */
export function ContentsDialogShell({
  title,
  description,
  busy,
  onRestore,
  onCancel,
  children,
}: ContentsDialogShellProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-border rounded-lg border border-border">{children}</ul>
        <DialogFooter className="flex-col sm:flex-row">
          <Button type="button" variant="outline" className={BUTTON_CLASS} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" className={BUTTON_CLASS} disabled={busy} onClick={onRestore}>
            Restore
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
