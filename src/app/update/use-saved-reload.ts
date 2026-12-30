import { useDatabase, useSaveState } from '@/db';

import { useUpdateReload } from './use-update-reload';

/** The app's Reload, which waits until every change is saved. */
export function useSavedReload() {
  const { tracker } = useDatabase();
  const { unsavedCount, status } = useSaveState();
  return useUpdateReload({
    settled: unsavedCount === 0 && status === 'idle',
    flush: () => {
      void tracker.flush();
    },
  });
}
