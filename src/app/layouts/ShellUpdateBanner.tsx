import { useDatabase, useSaveState } from '@/db';

import { useUpdateReload } from '../update/use-update-reload';
import { UpdateBanner } from './UpdateBanner';

/** The update banner for the app frame: Reload waits until every change is saved. */
export function ShellUpdateBanner() {
  const { tracker } = useDatabase();
  const { unsavedCount, status } = useSaveState();
  const { ready, busy, reload } = useUpdateReload({
    settled: unsavedCount === 0 && status === 'idle',
    flush: () => {
      void tracker.flush();
    },
  });
  if (!ready) return null;
  return <UpdateBanner busy={busy} onReload={reload} />;
}
