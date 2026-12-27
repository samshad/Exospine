import { Button } from '@/components/ui/button';
import { useState } from 'react';

import { UpdateBanner } from '../layouts/UpdateBanner';
import { useUpdateReload } from '../update/use-update-reload';

interface ParkedTabPageProps {
  /** "Use here": takes the data from the other tab; the page reloads when it is done. */
  onUseHere: () => Promise<void>;
}

function noFlush() {
  return undefined;
}

export function ParkedTabPage({ onUseHere }: ParkedTabPageProps) {
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  // A Parked Tab saves nothing, so Reload never waits.
  const update = useUpdateReload({ settled: true, flush: noFlush });

  function useHere() {
    setWorking(true);
    setFailed(false);
    onUseHere().catch(() => {
      setFailed(true);
      setWorking(false);
    });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      {update.ready && <UpdateBanner busy={update.busy} onReload={update.reload} />}
      <h1 className="text-2xl font-bold">Exospine is open in another tab</h1>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Could not switch to this tab. Try again.
        </p>
      )}
      <div>
        <Button type="button" disabled={working} onClick={useHere}>
          Use here
        </Button>
      </div>
    </main>
  );
}
