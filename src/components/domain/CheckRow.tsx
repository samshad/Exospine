import { cn } from 'cn';

/** One labelled checkbox row of a pick list. */
export function CheckRow({
  id,
  label,
  checked,
  indent = false,
  onToggle,
}: {
  id: string;
  label: string;
  checked: boolean;
  indent?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={cn('flex min-h-11 items-center gap-3', indent && 'pl-6')}>
      <input
        id={id}
        type="checkbox"
        className="size-5 accent-primary"
        checked={checked}
        onChange={onToggle}
      />
      <label htmlFor={id} className="min-w-0 flex-1 text-sm wrap-anywhere">
        {label}
      </label>
    </div>
  );
}
