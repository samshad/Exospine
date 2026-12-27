import { Switch } from '@/components/ui/switch';
import { cn } from 'cn';
import { ChevronDownIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';

/** A folded "More options" disclosure: the button with its chevron, then the panel when open. */
export function MoreOptions({
  id,
  summary,
  children,
}: {
  /** The panel's id, for `aria-controls`. */
  id: string;
  /** A line under the label that says what is set inside. */
  summary?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm"
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        <span>
          <span className="font-medium">More options</span>
          {summary !== undefined && (
            <span className="block text-xs text-muted-foreground">{summary}</span>
          )}
        </span>
        <ChevronDownIcon className={cn('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="space-y-4">
          {children}
        </div>
      )}
    </div>
  );
}

/** One switch row: label, optional note, and the switch. */
export function SwitchRow({
  id,
  label,
  note,
  checked,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <div>
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
        {note !== undefined && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
