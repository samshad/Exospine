import { useRef } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** "Discard changes?": shown while a close is blocked by unsaved edits. */
export function DiscardDialog({
  open,
  saving,
  keepEditing,
  discard,
  returnFocus,
  message,
  title = 'Discard changes?',
  discardLabel = 'Discard',
}: {
  open: boolean;
  /** A save is still in flight, so the editor cannot be discarded yet. */
  saving: boolean;
  keepEditing: () => void;
  discard: () => void;
  /** Puts focus back in the editor once this prompt has closed. */
  returnFocus: () => void;
  /** What would be lost, e.g. "You have unsaved changes in this entry." */
  message: string;
  /** The heading; "Discard changes?" unless given. */
  title?: string;
  /** The confirm button text; "Discard" unless given (e.g. "Discard and duplicate"). */
  discardLabel?: string;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) keepEditing();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          keepRef.current?.focus();
        }}
        // There is no trigger to return to, so Radix would drop focus on the page.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={discard}>
            {discardLabel}
          </Button>
          <Button ref={keepRef} type="button" onClick={keepEditing}>
            Keep Editing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
