import { type ReactNode, useId } from 'react';

import { Select, SelectContent, SelectTrigger, SelectValue } from '../ui/select';

interface SelectFieldProps {
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  error?: string | undefined;
  /** A line under the label, above the trigger; the trigger is described by it. */
  description?: string | undefined;
  /** Locked, and looks it, while a change saves. */
  disabled?: boolean;
  /** The `SelectItem`s. */
  children: ReactNode;
}

/** A labelled dropdown with an optional error line; the shell of the pickers. */
export function SelectField({
  label,
  placeholder,
  value,
  onValueChange,
  error,
  description,
  disabled,
  children,
}: SelectFieldProps) {
  const triggerId = useId();
  const errorId = useId();
  const descriptionId = useId();
  const describedBy = [description ? descriptionId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="space-y-1.5">
      <label htmlFor={triggerId} className="text-sm font-medium">
        {label}
      </label>
      {description && (
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger
          id={triggerId}
          className="w-full"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
