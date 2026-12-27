import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useId } from 'react';

const NONE_VALUE = '__none__';

interface ColumnSelectRowProps {
  readonly label: string;
  readonly value: string | null;
  readonly headers: readonly string[];
  readonly optional?: boolean;
  readonly onChange: (value: string | null) => void;
}

/** One mapping row: a label and the file column that fills it. */
export function ColumnSelectRow({
  label,
  value,
  headers,
  optional = false,
  onChange,
}: ColumnSelectRowProps) {
  const id = useId();
  const selectableHeaders = headers.filter((h) => h !== '');
  return (
    <div className="flex flex-col gap-1.5 sm:grid sm:grid-cols-[13rem_1fr] sm:items-center sm:gap-4">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Select
        // Empty shows the placeholder; only an optional column has a "None" to choose.
        value={value ?? (optional ? NONE_VALUE : '')}
        onValueChange={(next) => {
          onChange(next === NONE_VALUE ? null : next);
        }}
      >
        <SelectTrigger id={id} className="min-h-11 w-full">
          <SelectValue placeholder={optional ? 'None' : 'Select column'} />
        </SelectTrigger>
        <SelectContent>
          {optional && <SelectItem value={NONE_VALUE}>None</SelectItem>}
          {selectableHeaders.map((header) => (
            <SelectItem key={header} value={header}>
              {header}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
