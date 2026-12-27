import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useRef } from 'react';

import type { KindSwitchText } from '../model/kind-switch-text';

/** Says what a Kind switch changes; the editor stays open under it. */
export function KindSwitchDialog({
  text,
  onCancel,
  onConfirm,
  onCloseAutoFocus,
}: {
  text: KindSwitchText | null;
  onCancel: () => void;
  onConfirm: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={text !== null}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[420px]"
        onCloseAutoFocus={onCloseAutoFocus}
        // The second click of a double-click on "Save" lands beside the dialog or on an answer.
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancelRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="min-w-0 wrap-anywhere">{text?.title}</DialogTitle>
          <DialogDescription className="sr-only">
            What changes when the Kind switches
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-sm">
          {text !== null && text.lines.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {text.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground">{text?.footer}</p>
        </div>
        <DialogFooter className="press-guard">
          <Button ref={cancelRef} type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" onClick={onConfirm}>
            {text?.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
