import type { RefusedSaves as RefusedSavesState } from '@/db';
import { cn } from 'cn';
import { type MouseEvent, useCallback, useId, useRef } from 'react';

import { Button } from '@/components/ui/button';

import { useRefusedText } from './use-refused-text';

/** Past this many, the messages scroll in their own area, so the page stays in reach. */
const SHOWN_WHOLE = 3;

/** One line per change that waited and was refused later (ADR 0048), until dismissed or saved after all. */
export function RefusedSaves({ saves, dismiss }: Pick<RefusedSavesState, 'saves' | 'dismiss'>) {
  const text = useRefusedText();
  const area = useRef<HTMLDivElement>(null);
  const prefix = useId();
  const shown = text === null ? [] : saves;

  const close = (event: MouseEvent<HTMLButtonElement>, id: number) => {
    // Moved before the button goes, so the focus is never lost to the top of the page.
    const next = event.currentTarget.closest('li')?.nextElementSibling?.querySelector('button');
    (next ?? area.current)?.focus();
    dismiss(id);
  };

  // A message can also go by itself; this runs while its button is still there with the focus.
  const keepFocus = useCallback(
    (button: HTMLButtonElement) => () => {
      if (button === document.activeElement) area.current?.focus();
    },
    [],
  );

  // Always there, so a screen reader hears a message that is added to it.
  return (
    <div
      ref={area}
      role="group"
      aria-label="Changes not saved"
      aria-live="polite"
      tabIndex={-1}
      className={cn(
        'bg-warning-soft text-sm text-warning outline-none',
        shown.length > SHOWN_WHOLE && 'max-h-60 overflow-y-auto',
      )}
    >
      {shown.length > 0 && (
        <ul>
          {shown.map(({ id, refusal }) => {
            const textId = `${prefix}-${String(id)}`;
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
                <span id={textId} className="min-w-0 break-words">
                  {text?.(refusal)}
                </span>
                <Button
                  ref={keepFocus}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-describedby={textId}
                  onClick={(event) => {
                    close(event, id);
                  }}
                >
                  Dismiss
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
