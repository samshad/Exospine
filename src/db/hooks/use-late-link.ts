/** In the main chunk, so small: everything else is in `settle-uploads.ts`, loaded on mount. */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { useDatabase } from './database-context';
import { readUntilItWorks } from './read-until-it-works';
import type { Settling } from './settle-uploads';

export interface LateLinkMessage {
  /** The id of the upload it is about. */
  readonly id: string;
  readonly text: string;
}

export interface LateLinkView {
  readonly messages: readonly LateLinkMessage[];
  dismiss(id: string): void;
}

const NONE: readonly LateLinkMessage[] = [];

/**
 * Settles the uploads of saved Entries, and tells what could not be added. Settling goes on once
 * started, also after the caller is gone.
 */
export function useLateLink(): LateLinkView {
  const database = useDatabase();
  const queryClient = useQueryClient();
  const [settling, setSettling] = useState<Settling | null>(null);
  useEffect(() => {
    let mounted = true;
    void readUntilItWorks(
      async () => {
        const { settlingOf } = await import('./settle-uploads');
        if (mounted) setSettling(settlingOf(database, queryClient));
      },
      () => mounted,
    );
    return () => {
      mounted = false;
    };
  }, [database, queryClient]);
  const source = useMemo(
    () => ({
      subscribe: (listener: () => void) => settling?.subscribe(listener) ?? ((): void => undefined),
      read: () => settling?.messages() ?? NONE,
      dismiss: (id: string) => {
        settling?.dismiss(id);
      },
    }),
    [settling],
  );
  const messages = useSyncExternalStore(source.subscribe, source.read);
  return { messages, dismiss: source.dismiss };
}
