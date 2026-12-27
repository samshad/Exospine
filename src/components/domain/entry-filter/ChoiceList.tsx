import { cn } from 'cn';
import { CheckIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  /** A sub-heading shown before the first option of each group; options sit in the order given. */
  group?: string;
  /** A greyed row: still focusable. A ticked one can be unticked, an unticked one cannot be ticked. */
  disabled?: boolean;
  /** The reason under a greyed row. */
  note?: string;
}

interface ChoiceListProps<T extends string> {
  legend: string;
  options: readonly ChoiceOption<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
}

/**
 * A group of checkboxes: pick any number (OR within a kind). An unticked box is an empty
 * outline and a ticked one is filled with a tick, so the two never look alike.
 */
export function ChoiceList<T extends string>({
  legend,
  options,
  selected,
  onToggle,
}: ChoiceListProps<T>) {
  const base = useId();
  return (
    <fieldset className="grid gap-1">
      <legend className="sr-only">{legend}</legend>
      <ul className="grid gap-1">
        {options.map((option, index) => {
          const ticked = selected.includes(option.value);
          const noteId = `${base}-${String(index)}-note`;
          const heading =
            option.group !== undefined && option.group !== options[index - 1]?.group
              ? option.group
              : null;
          return (
            <li key={option.value}>
              {heading === null ? null : (
                <h4 className="pt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {heading}
                </h4>
              )}
              <label
                className={cn(
                  'flex min-h-9 min-w-0 items-center gap-2 text-sm',
                  option.disabled === true && 'text-muted-foreground',
                )}
              >
                <span className="relative inline-flex size-4 shrink-0">
                  <input
                    type="checkbox"
                    className="peer size-4 appearance-none rounded-[4px] border border-input bg-background outline-none checked:border-primary checked:bg-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 forced-colors:appearance-auto"
                    checked={ticked}
                    aria-disabled={option.disabled === true ? true : undefined}
                    aria-describedby={option.note === undefined ? undefined : noteId}
                    onChange={() => {
                      if (option.disabled === true && !ticked) return;
                      onToggle(option.value);
                    }}
                  />
                  <CheckIcon
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 size-4 p-px text-primary-foreground opacity-0 peer-checked:opacity-100 forced-colors:hidden"
                  />
                </span>
                <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
              </label>
              {option.note === undefined ? null : (
                <p id={noteId} className="pl-6 text-xs text-muted-foreground">
                  {option.note}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** A titled block of the panel. */
export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2 border-b pb-4 last:border-b-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}
