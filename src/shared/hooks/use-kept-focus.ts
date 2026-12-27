import { spendHeldKeys } from '@/shared/lib/second-press';
import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';

/** True when the control with the focus was turned off, or the focus is already gone. */
export function isFocusLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || active.matches(':disabled');
}

/**
 * Keeps the focus in the editor while a save turns its controls off: once it is kept, on the line
 * that says why, where a held key presses nothing. When they are on again, `returnFocus` gives it
 * back.
 */
export function useKeptFocus(
  off: boolean,
  kept: boolean,
  returnFocus: () => void,
): RefObject<HTMLDivElement | null> {
  const line = useRef<HTMLDivElement>(null);
  const giveBack = useEffectEvent(() => {
    if (!isFocusLost() && document.activeElement !== line.current) return;
    spendHeldKeys();
    returnFocus();
  });
  useEffect(() => {
    // A button that holds the focus while it is off, such as a footer's Delete, gives it up too.
    const heldByOff = document.activeElement?.getAttribute('aria-disabled') === 'true';
    if (kept && (heldByOff || isFocusLost())) line.current?.focus();
  }, [kept]);
  useEffect(() => {
    if (!off) return;
    return () => {
      giveBack();
    };
  }, [off]);
  return line;
}
