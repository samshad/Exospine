import { useEffect, useLayoutEffect } from 'react';

import { spendHeldKeys, watchPresses } from '@/shared/lib/second-press';

/** Ignores a second press, by pointer or by key, after a save that just closed a dialog. */
export function useSecondPressGuard(): void {
  useEffect(() => watchPresses(window), []);
}

/** For a dialog: a key still held when it closes or goes away presses nothing behind it. */
export function useSpendKeysOnClose(open: boolean | undefined): void {
  useLayoutEffect(() => (open === false ? undefined : spendHeldKeys), [open]);
}
