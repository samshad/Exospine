import { useDatabase } from '@/db';
import { useEffect } from 'react';
import { toast } from 'sonner';

/** Tells the user when a save fails; the tracker limits this to once per 30 seconds. */
export function useSaveNotice(): void {
  const { tracker } = useDatabase();
  useEffect(
    () => tracker.onNotice(() => toast.error('Could not save your changes. Retrying…')),
    [tracker],
  );
}
