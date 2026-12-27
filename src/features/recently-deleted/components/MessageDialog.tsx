import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ReactNode } from 'react';

interface MessageDialogProps {
  title: string;
  body: string;
  /** The buttons. */
  footer: ReactNode;
  onDismiss: () => void;
  /** Fields between the text and the buttons, such as a picker. */
  children?: ReactNode;
}

/** The shell every dialog on this page shares: title, body, optional fields, buttons. Render only while open. */
export function MessageDialog({ title, body, footer, onDismiss, children }: MessageDialogProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
          <DialogDescription className="wrap-anywhere">{body}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
