import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ReactNode } from 'react';

/** The editor dialog shell: at most 640 wide, full screen on a phone. */
export function EntryDialogShell({
  title,
  onCancel,
  onFocusInside,
  onOpenAutoFocus,
  showCloseButton = true,
  children,
}: {
  title: string;
  onCancel: () => void;
  /** Called with whatever gains focus, so "Keep Editing" can hand focus back. */
  onFocusInside: (target: EventTarget & HTMLElement) => void;
  /** Decides where the focus starts; it prevents the event when it set one. */
  onOpenAutoFocus: (event: Event) => void;
  showCloseButton?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="h-dvh max-w-full content-start overflow-y-auto rounded-none sm:h-auto sm:max-h-[90dvh] sm:max-w-[640px] sm:rounded-lg"
        aria-describedby={undefined}
        onFocus={(event) => {
          onFocusInside(event.target);
        }}
        onOpenAutoFocus={onOpenAutoFocus}
        showCloseButton={showCloseButton}
        closeLabel="Close editor"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
