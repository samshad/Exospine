import { useSaveState } from '@/db';
import { useEffect } from 'react';

/** Asks the browser to confirm before the tab is closed or reloaded with unsaved changes. */
export function useLeaveWarning(): void {
  const { unsavedCount, stopped } = useSaveState();
  // A tab that gave up the data must be free to reload.
  const unsaved = unsavedCount > 0 && !stopped;

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [unsaved]);
}
