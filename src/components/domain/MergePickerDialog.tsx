import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** One row of the merge picker: what is picked, how it reads, and what trails it. */
export interface MergePickerOption<T> {
  readonly key: string;
  readonly value: T;
  readonly label: string;
  readonly detail?: string | null;
  readonly trailing?: ReactNode;
}

interface MergePickerDialogProps<T> {
  open: boolean;
  title: string;
  emptyText: string;
  options: readonly MergePickerOption<T>[];
  onSelect: (value: T) => void;
  onClose: () => void;
}

/** Lists what a merge can go into, or explains when nothing can. */
export function MergePickerDialog<T>({
  open,
  title,
  emptyText,
  options,
  onSelect,
  onClose,
}: MergePickerDialogProps<T>) {
  if (!open) return null;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="min-w-0 break-words">{title}</DialogTitle>
        </DialogHeader>
        {options.length === 0 ? (
          <p className="min-w-0 text-sm break-words text-muted-foreground">{emptyText}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {options.map((option) => (
              <li key={option.key}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(option.value);
                  }}
                  className="flex min-h-[44px] w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-left hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{option.label}</span>
                    {option.detail != null && (
                      <span className="ml-2 text-sm text-muted-foreground">{option.detail}</span>
                    )}
                  </span>
                  {option.trailing}
                </button>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter className="sm:flex-wrap">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] sm:min-h-0"
            onClick={onClose}
          >
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
