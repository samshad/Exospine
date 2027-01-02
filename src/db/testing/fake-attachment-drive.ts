/**
 * The one fake of Drive for Attachments, behind the same port as the real client. One fake can
 * serve two clients, as two Devices of one account. Tests only.
 */
import { isDriveFileId } from '@/domain/attachments/attachment';
import { err, ok } from '@/domain/result';

import type { AttachmentDrive, UploadFile } from '../sync/attachment-drive';
import type { DriveResult } from '../sync/drive-port';
import { createFakeRequests, type FakeControls } from './fake-requests';

export type FakeAttachmentDriveOp = keyof AttachmentDrive;

export interface FakeAttachmentFile {
  /** The Drive file id. */
  readonly id: string;
  readonly name: string;
  readonly mediaType: string;
  readonly size: number;
  /** The id of the row. */
  readonly rowId: string;
  /** The id of the folder it is in. */
  readonly folder: string;
  /** Also true when its folder is in the trash. */
  readonly trashed: boolean;
}

export interface FakeAttachmentFolder {
  readonly id: string;
  readonly trashed: boolean;
}

export interface FakeAttachmentDrive extends AttachmentDrive, FakeControls<FakeAttachmentDriveOp> {
  /** Every file Drive holds, those in the trash too, oldest first. */
  files(): readonly FakeAttachmentFile[];
  /** The files in the trash. */
  trashedFiles(): readonly FakeAttachmentFile[];
  /** Every folder, oldest first. */
  folders(): readonly FakeAttachmentFolder[];
  /** Every upload under way has now sent this many bytes. Use with `hold('upload')`. */
  reportProgress(sent: number): void;
  /** The person puts a file or a folder into the trash in Drive. */
  putInTrash(id: string): void;
  /** The person deletes a file or a folder for good. A folder takes its files with it. */
  vanish(id: string): void;
}

type Stored = Omit<FakeAttachmentFile, 'trashed'> & { trashed: boolean; readonly blob: Blob };

const GONE = { fault: 'gone' } as const;
const FAILED = { fault: 'failed' } as const;

export function createFakeAttachmentDrive(): FakeAttachmentDrive {
  const { request, controls } = createFakeRequests<FakeAttachmentDriveOp>();
  const stored = new Map<string, Stored>();
  /** Folder id to "is in the trash". */
  const folders = new Map<string, boolean>();
  const running = new Set<(sent: number) => void>();
  let ids = 0;
  let madeFolders = 0;

  const isTrashed = (file: Stored) => file.trashed || folders.get(file.folder) === true;

  const fileOf = (file: Stored): FakeAttachmentFile => ({
    id: file.id,
    name: file.name,
    mediaType: file.mediaType,
    size: file.size,
    rowId: file.rowId,
    folder: file.folder,
    trashed: isTrashed(file),
  });

  const files = () => [...stored.values()].map(fileOf);

  /** The oldest folder that is not in the trash, made when there is none. */
  function liveFolder(): string {
    for (const [id, trashed] of folders) if (!trashed) return id;
    madeFolders += 1;
    const id = `fake-folder-${String(madeFolders)}`;
    folders.set(id, false);
    return id;
  }

  /** A second file with the same id is done and changes nothing. */
  function store(file: UploadFile): void {
    const { driveFileId: id, name, mediaType, blob } = file;
    if (stored.has(id)) return;
    const row = { rowId: file.id, folder: liveFolder(), trashed: false };
    stored.set(id, { id, name, mediaType, blob, size: blob.size, ...row });
  }

  async function upload(
    file: UploadFile,
    onProgress: (sent: number) => void,
    signal: AbortSignal,
  ): Promise<DriveResult<void>> {
    if (!isDriveFileId(file.driveFileId) || signal.aborted) return err(FAILED);
    let most = 0;
    const report = (sent: number) => {
      const next = Math.min(sent, file.blob.size);
      if (signal.aborted || next <= most) return;
      most = next;
      onProgress(next);
    };
    running.add(report);
    const result = await request<undefined>(
      'upload',
      () => {
        if (!stored.has(file.driveFileId)) report(file.blob.size);
        // The caller may give up on hearing of the last byte.
        if (signal.aborted) return err(FAILED);
        store(file);
        return ok(undefined);
      },
      signal,
    );
    running.delete(report);
    return result;
  }

  return {
    ...controls,
    files,
    trashedFiles: () => files().filter((file) => file.trashed),
    folders: () => [...folders].map(([id, trashed]) => ({ id, trashed })),
    reportProgress(sent) {
      for (const report of running) report(sent);
    },
    putInTrash(id) {
      const file = stored.get(id);
      if (file) file.trashed = true;
      else if (folders.has(id)) folders.set(id, true);
      else throw new Error(`no file or folder ${id}`);
    },
    vanish(id) {
      if (stored.delete(id)) return;
      if (!folders.delete(id)) throw new Error(`no file or folder ${id}`);
      for (const file of [...stored.values()]) if (file.folder === id) stored.delete(file.id);
    },
    newFileId: () =>
      request('newFileId', () => {
        ids += 1;
        return ok(`fake-file-${String(ids)}`);
      }),
    folder: () => request('folder', () => ok(liveFolder())),
    upload,
    async state(id) {
      if (!isDriveFileId(id)) return err(GONE);
      return request('state', () => {
        const file = stored.get(id);
        if (!file) return err(GONE);
        return ok(isTrashed(file) ? 'trashed' : 'there');
      });
    },
    async download(id, signal) {
      if (!isDriveFileId(id)) return err(GONE);
      if (signal.aborted) return err(FAILED);
      return request(
        'download',
        () => {
          const file = stored.get(id);
          return file ? ok(new Blob([file.blob], { type: file.mediaType })) : err(GONE);
        },
        signal,
      );
    },
    async trash(id) {
      if (!isDriveFileId(id)) return ok(undefined);
      return request('trash', () => {
        const file = stored.get(id);
        if (file) file.trashed = true;
        return ok(undefined);
      });
    },
  };
}
