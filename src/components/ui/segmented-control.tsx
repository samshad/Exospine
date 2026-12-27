import { SEGMENT_CLASS, SEGMENT_GROUP_CLASS } from '@/shared/lib/segment-classes';
import { nextSegmentIndex } from '@/shared/lib/segment-keys';
import { cn } from 'cn';
import { useRef } from 'react';

interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** A save is running: the switch takes no press, but unlike `disabled` it keeps the focus. */
  saving?: boolean;
  /** The id of the help line that describes the group. */
  describedBy?: string;
}

/** A radiogroup shown as joined segments; arrow keys, Home and End move the choice. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  saving = false,
  describedBy,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-describedby={describedBy}
      aria-disabled={saving ? true : undefined}
      className={SEGMENT_GROUP_CLASS}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            data-label={option.label}
            aria-checked={selected}
            aria-disabled={saving ? true : undefined}
            disabled={disabled}
            tabIndex={index === selectedIndex ? 0 : -1}
            onClick={() => {
              if (saving) return;
              onChange(option.value);
            }}
            onKeyDown={(event) => {
              const next = nextSegmentIndex(event.key, index, options.length);
              const target = next === null ? undefined : options[next];
              if (!target) return;
              event.preventDefault();
              if (saving) return;
              onChange(target.value);
              refs.current[next ?? 0]?.focus();
            }}
            className={cn(
              SEGMENT_CLASS,
              'aria-disabled:cursor-default aria-disabled:opacity-50',
              selected && 'bg-accent font-bold text-accent-foreground',
            )}
          >
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
