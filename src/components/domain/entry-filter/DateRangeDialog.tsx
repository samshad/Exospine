import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { compareCivilDates, parseCivilDate, type CivilDate } from '@/domain';
import { useId, useState } from 'react';

interface DateRangeDialogProps {
  open: boolean;
  from: CivilDate | null;
  to: CivilDate | null;
  onOpenChange: (open: boolean) => void;
  onApply: (from: CivilDate | null, to: CivilDate | null) => void;
  /** Both dates are needed: Apply waits for them and Clear is not shown (the picker's Custom range). */
  required?: boolean;
  /** Where focus goes when the dialog closes; the caller returns it to the opener. */
  onCloseAutoFocus?: (event: Event) => void;
}

function toDate(text: string): CivilDate | null {
  const parsed = parseCivilDate(text);
  return parsed.ok ? parsed.value : null;
}

function DateRangeForm({
  from,
  to,
  required = false,
  onOpenChange,
  onApply,
}: Omit<DateRangeDialogProps, 'open' | 'onCloseAutoFocus'>) {
  const [draftFrom, setDraftFrom] = useState<CivilDate | null>(from);
  const [draftTo, setDraftTo] = useState<CivilDate | null>(to);
  const fromId = useId();
  const toId = useId();
  const backwards =
    draftFrom !== null && draftTo !== null && compareCivilDates(draftFrom, draftTo) > 0;
  const blocked = backwards || (required && (draftFrom === null || draftTo === null));

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (blocked) return;
        onApply(draftFrom, draftTo);
        onOpenChange(false);
      }}
    >
      <DialogHeader>
        <DialogTitle>Date range</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor={fromId} className="text-sm font-medium">
            From
          </label>
          <Input
            id={fromId}
            type="date"
            value={draftFrom ?? ''}
            onChange={(event) => {
              setDraftFrom(toDate(event.target.value));
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={toId} className="text-sm font-medium">
            To
          </label>
          <Input
            id={toId}
            type="date"
            value={draftTo ?? ''}
            onChange={(event) => {
              setDraftTo(toDate(event.target.value));
            }}
          />
        </div>
      </div>
      <DialogFooter>
        {!required && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onApply(null, null);
              onOpenChange(false);
            }}
          >
            Clear
          </Button>
        )}
        <Button type="submit" disabled={blocked}>
          Apply
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Pick From and To (both inclusive). Apply commits; Clear removes the range; the corner x closes without a change. */
export function DateRangeDialog({ open, onCloseAutoFocus, ...rest }: DateRangeDialogProps) {
  return (
    <Dialog open={open} onOpenChange={rest.onOpenChange}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={onCloseAutoFocus}>
        {open ? <DateRangeForm {...rest} /> : null}
      </DialogContent>
    </Dialog>
  );
}
