import { useMemo, useSyncExternalStore } from 'react';

import type { SessionService, SessionState } from '../session/session-service';
import { useDatabase } from './database-context';

export function useSession(): SessionState {
  const { session } = useDatabase();
  return useSyncExternalStore(session.subscribe, session.getState);
}

export type SessionActions = Pick<SessionService, 'signIn' | 'signOut' | 'check' | 'start'>;

/** The same functions for as long as the database lives, so an effect may depend on them. */
export function useSessionActions(): SessionActions {
  const { session } = useDatabase();
  return useMemo(
    () => ({
      signIn: (hint) => session.signIn(hint),
      signOut: () => session.signOut(),
      check: () => session.check(),
      start: (outcome) => session.start(outcome),
    }),
    [session],
  );
}
