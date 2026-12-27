import { formatTimeOfDayToMinute, parseTimeOfDay } from '@/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useState } from 'react';

interface EntryTimeFieldProps {
  /** Whole seconds since midnight; null when no time is set. */
  timeOfDay: number | null;
  /** A whole time, or null once the field is emptied: the Entry then has no time. */
  onChange: (timeOfDay: number | null) => void;
  /** Sets the time to the device's current time. */
  onEditTime: () => void;
  /** Restores a stored Entry's date and, unless it is a Balance Correction (which keeps its time), its time; leave out when there is nothing stored. */
  onUseOriginal?: () => void;
  /** False where the time cannot change (a Balance Correction); default true. */
  timeEditable?: boolean;
  /** False where "Use original date" has nothing it may put back; it stays visible, disabled. */
  originalDateEditable?: boolean;
}

/** The optional time: empty until "Edit time"; emptying it removes the time; "Use original date" restores a stored Entry's date and time. */
export function EntryTimeField({
  timeOfDay,
  onChange,
  onEditTime,
  onUseOriginal,
  timeEditable = true,
  originalDateEditable = true,
}: EntryTimeFieldProps) {
  // The field stays on screen while it is being emptied, until focus leaves it.
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <fieldset disabled={!timeEditable} className="m-0 min-w-0 border-0 p-0">
        {timeOfDay !== null || open ? (
          <Input
            type="time"
            aria-label="Time"
            value={timeOfDay === null ? '' : formatTimeOfDayToMinute(timeOfDay)}
            onChange={(event) => {
              // Emptied, or half typed, reads as no time.
              setOpen(true);
              onChange(parseTimeOfDay(event.target.value));
            }}
            onBlur={() => {
              setOpen(false);
            }}
            className="w-auto"
          />
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={onEditTime}>
            Edit time
          </Button>
        )}
      </fieldset>
      {onUseOriginal !== undefined && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!originalDateEditable}
          onClick={onUseOriginal}
        >
          Use original date
        </Button>
      )}
    </div>
  );
}
