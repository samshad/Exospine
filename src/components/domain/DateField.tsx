import {
  addDays,
  compareCivilDates,
  formatCivilDate,
  parseCivilDate,
  type CivilDate,
} from '@/domain';
import { useId } from 'react';

import { Button } from '../ui/button';
import { Input } from '../ui/input';

const FUTURE_NOTE_TEXT = 'This date is in the future.';

interface DateFieldProps {
  value: CivilDate;
  today: CivilDate;
  onChange: (date: CivilDate) => void;
  /** Defaults to "Date". */
  label?: string;
  /** Fixed: the read-out stays, the shortcuts and the picker are off. */
  disabled?: boolean;
  /** Shown under the picker and read out; it describes the date input. */
  error?: string | null;
  /** Says under the picker that a date after today is in the future; an error takes its place. */
  futureNote?: boolean;
}

/** The Entry date: a read-out, Today and Yesterday shortcuts, and a date picker. */
export function DateField({
  value,
  today,
  onChange,
  label = 'Date',
  disabled = false,
  error = null,
  futureNote = false,
}: DateFieldProps) {
  const labelId = useId();
  const messageId = useId();
  const yesterday = addDays(today, -1);
  const isFuture = compareCivilDates(value, today) > 0;
  // One message at a time: the caller's error first, then the note.
  const note = error === null && futureNote && isFuture ? FUTURE_NOTE_TEXT : null;

  return (
    <div role="group" aria-labelledby={labelId} className="space-y-1.5">
      <span id={labelId} className="block text-sm font-medium">
        {label}
      </span>
      <p className="text-base">{formatCivilDate(value)}</p>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={disabled}
            variant={value === today ? 'default' : 'outline'}
            aria-pressed={value === today}
            onClick={() => {
              onChange(today);
            }}
          >
            Today
          </Button>
          <Button
            type="button"
            disabled={disabled}
            variant={value === yesterday ? 'default' : 'outline'}
            aria-pressed={value === yesterday}
            onClick={() => {
              onChange(yesterday);
            }}
          >
            Yesterday
          </Button>
          <Input
            type="date"
            aria-label="Pick a date"
            disabled={disabled}
            value={value}
            aria-invalid={error === null ? undefined : true}
            aria-describedby={(error ?? note) === null ? undefined : messageId}
            onChange={(event) => {
              const parsed = parseCivilDate(event.target.value);
              if (parsed.ok) onChange(parsed.value);
            }}
            className="w-auto"
          />
        </div>
        {/* Always there, so that a screen reader hears the note appear; empty it takes no room. */}
        {futureNote && (
          <div aria-live="polite">
            {note !== null && (
              <p id={messageId} className="mt-1.5 text-sm text-muted-foreground">
                {note}
              </p>
            )}
          </div>
        )}
        {error !== null && (
          <p id={messageId} role="alert" className="mt-1.5 text-sm wrap-anywhere text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
