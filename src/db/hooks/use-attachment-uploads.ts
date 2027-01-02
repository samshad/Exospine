import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { Upload } from '@/domain/attachments/upload';

import { type AttachmentUploads, uploadsOf } from '../sync/attachment-uploads';
import { useDatabase } from './database-context';
import { readUntilItWorks } from './read-until-it-works';

type UploadActions = Pick<AttachmentUploads, 'add' | 'retry' | 'discard'>;

export interface AttachmentUploadsView extends UploadActions {
  readonly uploads: readonly Upload[];
}

/** The functions are the same for as long as the database lives, so an effect may depend on them. */
export function useAttachmentUploads(): AttachmentUploadsView {
  const store = uploadsOf(useDatabase());
  const source = useMemo(
    () => ({
      subscribe: (listener: () => void) => store.subscribe(listener),
      read: () => store.getUploads(),
    }),
    [store],
  );
  const actions = useMemo<UploadActions>(
    () => ({
      add: (files) => store.add(files),
      retry: (id) => {
        store.retry(id);
      },
      discard: (id) => {
        store.discard(id);
      },
    }),
    [store],
  );
  const uploads = useSyncExternalStore(source.subscribe, source.read);
  return { uploads, ...actions };
}

/**
 * Keeps these uploads for as long as the caller is mounted, and loads ahead what a save with them
 * needs, so that the save does not depend on loading a file at that moment.
 */
export function useHeldUploads(ids: readonly string[]): void {
  const store = uploadsOf(useDatabase());
  // By content: the same ids in a new array must not give the lease back.
  const held = JSON.stringify(ids);
  useEffect(() => store.hold(JSON.parse(held) as string[]), [store, held]);
  useEffect(() => {
    let mounted = true;
    void readUntilItWorks(
      async () => {
        await import('./with-attachments');
      },
      () => mounted,
    );
    return () => {
      mounted = false;
    };
  }, []);
}
