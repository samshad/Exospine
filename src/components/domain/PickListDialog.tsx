import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface PickListOption {
  value: number;
  label: string;
}

/** A dialog with a scrollable list of values: a tap picks one at once and closes; Esc and the corner x change nothing. */
export function PickListDialog({
  open,
  title,
  closeLabel,
  listLabel,
  options,
  value,
  onOpenChange,
  onPick,
  onCloseAutoFocus,
}: {
  open: boolean;
  title: string;
  closeLabel?: string;
  listLabel: string;
  options: readonly PickListOption[];
  value: number;
  onOpenChange: (open: boolean) => void;
  onPick: (value: number) => void;
  /** Where focus goes when the dialog closes; the caller returns it to the opener. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        {...(closeLabel === undefined ? {} : { closeLabel })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <ul aria-label={listLabel} className="max-h-[60vh] overflow-y-auto">
          {options.map((option) => (
            <li key={option.value}>
              <Button
                type="button"
                variant={option.value === value ? 'secondary' : 'ghost'}
                className="w-full justify-start"
                aria-pressed={option.value === value}
                autoFocus={option.value === value}
                onClick={() => {
                  onPick(option.value);
                }}
              >
                {option.label}
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
