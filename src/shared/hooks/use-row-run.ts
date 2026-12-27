import { useState } from 'react';

import type { EditorSession } from './use-editor-session';

/**
 * The runner for a row action (Archive, Unarchive, Delete) outside an editor session. It has the
 * same `run` contract as the session's and holds `busy` while a write is in flight.
 */
export function useRowRun(): { readonly run: EditorSession['run']; readonly busy: boolean } {
  const [busy, setBusy] = useState(false);
  const run: EditorSession['run'] = (write, done, failed) => {
    setBusy(true);
    write()
      .then(done)
      .catch((error: unknown) => {
        failed?.(error);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return { run, busy };
}
