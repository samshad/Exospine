import { useSavedReload } from '../update/use-saved-reload';
import { UpdateBanner } from './UpdateBanner';

/** The update banner for the app frame: Reload waits until every change is saved. */
export function ShellUpdateBanner() {
  const { ready, busy, reload } = useSavedReload();
  if (!ready) return null;
  return <UpdateBanner busy={busy} onReload={reload} />;
}
