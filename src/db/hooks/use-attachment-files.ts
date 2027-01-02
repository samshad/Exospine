import { useMemo } from 'react';

import { err } from '@/domain/result';

import type { Database } from '../startup/start-database';
import type { AttachmentDrive } from '../sync/attachment-drive';
import type { DriveResult } from '../sync/drive-port';
import { useDatabase } from './database-context';

/** Reads only: nothing here uploads or trashes. Neither call throws. */
export type AttachmentFiles = Pick<AttachmentDrive, 'state' | 'download'>;

async function withDrive<T>(
  database: Database,
  call: (drive: AttachmentDrive) => Promise<DriveResult<T>>,
): Promise<DriveResult<T>> {
  let drive;
  try {
    drive = await database.attachmentDrive?.();
  } catch {
    return err({ fault: 'offline' });
  }
  return drive ? call(drive) : err({ fault: 'failed' });
}

export function useAttachmentFiles(): AttachmentFiles {
  const database = useDatabase();
  return useMemo<AttachmentFiles>(
    () => ({
      state: (id) => withDrive(database, (drive) => drive.state(id)),
      download: (id, signal) => withDrive(database, (drive) => drive.download(id, signal)),
    }),
    [database],
  );
}
