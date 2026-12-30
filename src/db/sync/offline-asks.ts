/**
 * When a run may ask the login server again for an `offline` session. At start the session has
 * just asked, so a load asks once; the timed runs still bring it back after a short outage.
 */
import { deviceNow } from '@/shared/lib/device-clock';

import type { SessionService, SessionState } from '../session/session-state';

const ASK_AGAIN_MS = 20_000;

export function createOfflineAsks(session: Pick<SessionService, 'getState' | 'check'>) {
  let last = deviceNow();
  let kind: SessionState['kind'] = session.getState().kind;

  function due(): boolean {
    const since = deviceNow() - last;
    // A clock that was set back must not stop the asking.
    return since < 0 || since >= ASK_AGAIN_MS;
  }

  async function ask(): Promise<void> {
    last = deviceNow();
    await session.check();
  }

  return {
    /** For each change of the session. */
    seen: (): void => {
      const next = session.getState().kind;
      if (next === 'offline' && kind !== 'offline') last = deviceNow();
      kind = next;
    },
    /** A run by itself. */
    forRun: async (): Promise<void> => {
      if (session.getState().kind === 'offline' && due()) await ask();
    },
    /** The browser is online again: the run that follows asks. */
    online: (): void => {
      last = -Infinity;
    },
    /** A press of the person: asked at once. */
    now: async (): Promise<void> => {
      if (session.getState().kind === 'offline') await ask();
    },
  };
}
