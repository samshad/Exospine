import type { ComponentProps } from 'react';

import { cn } from 'cn';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface DeleteDialogAction {
  key: string;
  label: string;
  variant: ComponentProps<typeof Button>['variant'];
  /** Runs on click. The dialog does not close itself; the handler decides. */
  onSelect?: () => void;
  /** Renders a router link instead of a button (e.g. "Show entries"); closing the dialog on click. */
  to?: string;
}

export interface DeleteDialogProps {
  open: boolean;
  title: string;
  message: string;
  /** Under the title: what the dialog is about (e.g. the item's name). */
  subtitle?: string | null;
  note?: string | null;
  /** A write is in flight: every button is disabled and Escape does nothing. */
  busy?: boolean;
  onClose: () => void;
  /** For a dialog opened without a trigger: puts the focus back on close. */
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>['onCloseAutoFocus'];
  /** Off: a press beside the dialog leaves it open; its buttons and Escape still close. */
  closeOnOutsidePress?: boolean;
  /** No button takes a press from mouse or touch at first; the keyboard and Escape are immediate. */
  pressGuard?: boolean;
  /** The button that only closes. */
  cancelLabel?: string;
  /** The look of that button. */
  cancelVariant?: DeleteDialogAction['variant'];
  /** Extra buttons after Cancel, in order. */
  actions: readonly DeleteDialogAction[];
}

const BUTTON_CLASS = 'min-h-[44px] sm:min-h-0';

/** The delete dialog: explains why an item can't be deleted (with ways forward), or asks to confirm the delete. */
export function DeleteDialog({
  open,
  title,
  message,
  subtitle = null,
  note = null,
  busy = false,
  cancelLabel = 'Cancel',
  cancelVariant = 'outline',
  closeOnOutsidePress = true,
  pressGuard = false,
  onClose,
  onCloseAutoFocus,
  actions,
}: DeleteDialogProps) {
  if (!open) return null;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={onCloseAutoFocus}
        onInteractOutside={(event) => {
          if (!closeOnOutsidePress) event.preventDefault();
        }}
        // The second half of a double press lands here and would select a word.
        onMouseDown={(event) => {
          if (pressGuard && event.detail > 1) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="min-w-0 wrap-anywhere">{title}</DialogTitle>
          {subtitle !== null && (
            <p className="min-w-0 text-sm font-medium wrap-anywhere">{subtitle}</p>
          )}
          <DialogDescription className="min-w-0 wrap-anywhere">{message}</DialogDescription>
        </DialogHeader>
        {note !== null && (
          <p className="min-w-0 text-sm wrap-anywhere text-muted-foreground">{note}</p>
        )}
        <DialogFooter className={cn('sm:flex-wrap', pressGuard && 'press-guard')}>
          <Button
            type="button"
            variant={cancelVariant}
            className={BUTTON_CLASS}
            disabled={busy}
            onClick={onClose}
          >
            {cancelLabel}
          </Button>
          {actions.map((action) =>
            action.to !== undefined ? (
              <Button key={action.key} asChild variant={action.variant} className={BUTTON_CLASS}>
                <Link to={action.to} onClick={onClose}>
                  {action.label}
                </Link>
              </Button>
            ) : (
              <Button
                key={action.key}
                type="button"
                variant={action.variant}
                className={BUTTON_CLASS}
                disabled={busy}
                onClick={action.onSelect}
              >
                {action.label}
              </Button>
            ),
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
