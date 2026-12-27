import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { MERGE_IRREVERSIBLE_TEXT } from '@/shared/lib/merge-texts';

const BUTTON_CLASS = 'min-h-[44px] sm:min-h-0';

interface MergeConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  lines: readonly string[];
  merging: boolean;
  /** False while a count the dialog states is still loading: Merge stays disabled. */
  ready: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirms an irreversible merge, with extra lines on what else it moves or removes. */
export function MergeConfirmDialog({
  open,
  title,
  body,
  lines,
  merging,
  ready,
  onConfirm,
  onClose,
}: MergeConfirmDialogProps) {
  if (!open) return null;
  const guardedClose = (next: boolean) => {
    if (!next && !merging) onClose();
  };

  return (
    <Dialog open onOpenChange={guardedClose}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="min-w-0 break-words">{title}</DialogTitle>
          <DialogDescription className="min-w-0 break-words">{body}</DialogDescription>
        </DialogHeader>
        {lines.map((line) => (
          <p key={line} className="min-w-0 text-sm break-words">
            {line}
          </p>
        ))}
        <p className="min-w-0 text-sm break-words text-muted-foreground">
          {MERGE_IRREVERSIBLE_TEXT}
        </p>
        <DialogFooter className="sm:flex-wrap">
          <Button
            type="button"
            variant="outline"
            className={BUTTON_CLASS}
            disabled={merging}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className={BUTTON_CLASS}
            disabled={merging || !ready}
            onClick={onConfirm}
          >
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
