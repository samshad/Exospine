import { Input } from '../ui/input';

const LABEL = 'text-sm font-medium';

/** One labelled text field with its error line under it. */
export function TextField({
  id,
  label,
  value,
  error,
  inputMode,
  maxLength,
  placeholder,
  className,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error: string | null;
  inputMode?: 'decimal';
  maxLength?: number;
  placeholder?: string;
  /** For the input itself. */
  className?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <Input
        id={id}
        value={value}
        inputMode={inputMode}
        maxLength={maxLength}
        placeholder={placeholder}
        className={className}
        aria-invalid={error === null ? undefined : true}
        aria-describedby={error === null ? undefined : `${id}-error`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {error !== null && (
        <p id={`${id}-error`} className="text-sm wrap-anywhere text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
