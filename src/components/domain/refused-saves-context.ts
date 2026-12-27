import { createContext, type ReactNode } from 'react';

/**
 * Says the lasting message (ADR 0048) of one of these save keys. The app gives it, because only the
 * app holds the messages; without it nothing is said.
 */
export const RefusedNoteContext = createContext<(keys: readonly string[]) => ReactNode>(() => null);
