/**
 * What an action of the person looks at before it waits for its turn: a run may be stuck behind a
 * save that gets no answer, so the look cannot wait in the slot.
 */
import type { QueryClient } from '@tanstack/react-query';

import { writeGateOf } from '../hooks/query-client';
import type { SaveTracker } from '../save/save-tracker';
import { savesHang } from '../save/saves-hang';

/** `queries`: null when Sync cannot act; the action itself then says why. */
export function createSaveWaits(tracker: SaveTracker, queries: () => QueryClient | null) {
  /** A stopped tab saves nothing more, so nothing is waited for. */
  const asks = () => (tracker.getState().stopped ? null : queries());

  return {
    /** `kind` when a waiting save gets no answer in 10 s. */
    whenHanging: async <K extends string>(kind: K): Promise<{ readonly kind: K } | null> => {
      return asks() && (await savesHang(tracker)) ? { kind } : null;
    },
    /** `saving` when the saves give no quiet moment in 10 s, at once when one is refused. */
    whenNotQuiet: async (): Promise<{ readonly kind: 'saving' } | null> => {
      const client = asks();
      const gate = client && writeGateOf(client);
      if (!gate || (await gate.quiet(tracker))) return null;
      return { kind: 'saving' };
    },
  };
}
