import { useDatabase, useSaveState } from '@/db';

import { changesText, UnsavedLine } from '@/components/domain';
import { Button } from '@/components/ui/button';

/** Shown on every page while changes are unsaved, and after a reload that lost some. */
export function SaveBanner() {
  const { tracker } = useDatabase();
  const { failedSinceIdle, unsavedCount, lostFromLastSession } = useSaveState();
  // Only once a save has really failed or hung, so a normal save never flashes this line.
  const showUnsaved = failedSinceIdle && unsavedCount > 0;
  if (!showUnsaved && lostFromLastSession === 0) return null;

  return (
    <div role="status" className="bg-warning-soft px-4 py-2 text-sm text-warning">
      {showUnsaved && <UnsavedLine count={unsavedCount} />}
      {lostFromLastSession > 0 && (
        <p className="flex items-center gap-3">
          <span>{changesText(lostFromLastSession)} from last time could not be saved</span>
          <Button type="button" size="sm" variant="outline" onClick={tracker.dismissLost}>
            Dismiss
          </Button>
        </p>
      )}
    </div>
  );
}
