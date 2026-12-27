import type { ReactNode } from 'react';

import { Input } from '@/components/ui/input';
import { type CivilDate, parseCivilDate } from '@/domain';
import { cn } from 'cn';

interface CivilDateInputProps {
  readonly id: string;
  readonly label: string;
  readonly value: CivilDate | null;
  /** The field must hold a date: the browser offers no clear control. */
  readonly required?: boolean;
  readonly error?: string | undefined;
  /** Classes for the wrapper, e.g. to size it in a row of fields. */
  readonly className?: string;
  /** An emptied field gives `null`, so an optional date can always be dropped. */
  readonly onChange: (date: CivilDate | null) => void;
  /** A hint under the field. */
  readonly children?: ReactNode;
}

/** A labelled native date input over a `CivilDate`, with its error line. */
export function CivilDateInput({
  id,
  label,
  value,
  required = false,
  error,
  className,
  onChange,
  children,
}: CivilDateInputProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        type="date"
        required={required}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : `${id}-error`}
        value={value ?? ''}
        onChange={(event) => {
          const parsed = parseCivilDate(event.target.value);
          if (parsed.ok) onChange(parsed.value);
          else if (event.target.value === '') onChange(null);
        }}
      />
      {error !== undefined && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
      {children}
    </div>
  );
}
