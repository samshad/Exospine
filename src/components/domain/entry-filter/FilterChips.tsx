import { XIcon } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';

import { captureOpener, focusBack, type Opener } from '@/shared/lib/focus-opener';
import { spendHeldKeys } from '@/shared/lib/second-press';

import { cn } from 'cn';

interface ChipView {
  readonly key: string;
  readonly label: string;
}

const REMOVE = 'button[data-remove-filter]';

/**
 * After a chip is removed, the focus goes to the x of the next chip, else of the one before, else
 * to the control before the row. Call the result with the pressed x.
 */
function useFocusAfterRemove() {
  const list = useRef<HTMLUListElement>(null);
  const removed = useRef<{ readonly opener: Opener | null; readonly at: number } | null>(null);
  const removes = () => [...(list.current?.querySelectorAll(REMOVE) ?? [])];
  // Every render: the chip can go a few renders after the press.
  useLayoutEffect(() => {
    if (removed.current === null) return;
    const { opener, at } = removed.current;
    if (opener?.element.isConnected === true) return;
    removed.current = null;
    if (document.activeElement !== document.body) return;
    // A key still held must not press the x that gets the focus.
    spendHeldKeys();
    const left = removes();
    focusBack(captureOpener(left[at] ?? left.at(-1) ?? null) ?? opener);
  });
  const remember = (x: Element) => {
    removed.current = { opener: captureOpener(x), at: removes().indexOf(x) };
  };
  return { list, remember };
}

interface FilterChipsProps<T extends ChipView> {
  chips: readonly T[];
  /** Opens what the chip belongs to: the Date range dialog for Dates, the panel for the rest. */
  onOpen: (chip: T) => void;
  /** False for a chip whose editor cannot open yet. Default: every chip opens. */
  canOpen?: (chip: T) => boolean;
  /** Removes just that filter. Without it no chip has an x. */
  onRemove?: (chip: T) => void;
  /** False for a chip that cannot be removed (no x on it). Default: every chip can. */
  canRemove?: (chip: T) => boolean;
  /** Extra items at the end of the row (the report's Clear all). */
  children?: ReactNode;
}

/**
 * The chips under the toolbar (Entries) and above the results (Custom Report). A chip opens its
 * editor; its optional x removes just that filter. Long names wrap.
 */
export function FilterChips<T extends ChipView>({
  chips,
  onOpen,
  canOpen,
  onRemove,
  canRemove,
  children,
}: FilterChipsProps<T>) {
  const { list, remember } = useFocusAfterRemove();
  if (chips.length === 0) return null;
  return (
    <ul ref={list} className="flex min-w-0 flex-wrap items-center gap-2">
      {chips.map((chip) => {
        const removable = onRemove !== undefined && (canRemove?.(chip) ?? true);
        return (
          <li
            key={chip.key}
            className="inline-flex max-w-full min-w-0 items-stretch rounded-2xl border bg-muted text-sm"
          >
            <button
              type="button"
              aria-label={`Filter: ${chip.label}. ${chip.key === 'dates' ? 'Change dates' : 'Open filters'}`}
              disabled={canOpen?.(chip) === false}
              onClick={() => {
                onOpen(chip);
              }}
              className={cn(
                'min-h-8 min-w-0 py-1 pl-3 text-left [overflow-wrap:anywhere] whitespace-normal outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                removable ? 'rounded-l-2xl pr-1' : 'rounded-2xl pr-3',
              )}
            >
              {chip.label}
            </button>
            {removable && (
              <button
                type="button"
                data-remove-filter=""
                aria-label={`Remove filter: ${chip.label}`}
                onClick={(event) => {
                  remember(event.currentTarget);
                  onRemove(chip);
                }}
                className="inline-flex min-h-8 shrink-0 items-center rounded-r-2xl py-1 pr-2 pl-1 outline-none hover:text-destructive focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
      {children}
    </ul>
  );
}
