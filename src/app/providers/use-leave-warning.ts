import { useAttachmentUploads, useSaveState } from '@/db';
import { useEffect } from 'react';

/** Asks the browser to confirm before the tab is closed or reloaded with unsaved changes or active uploads. */
export function useLeaveWarning(): void {
  const { unsavedCount, stopped } = useSaveState();
  const { uploads } = useAttachmentUploads();
  const hasActiveUpload = uploads.some(
    (upload) =>
      upload.state.kind === 'waiting' ||
      upload.state.kind === 'sending' ||
      upload.owner.kind === 'saving' ||
      upload.owner.kind === 'entry',
  );
  // A tab that gave up the data must be free to reload.
  const unsaved = (unsavedCount > 0 || hasActiveUpload) && !stopped;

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
