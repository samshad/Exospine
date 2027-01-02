/**
 * The Drive API v3 for Attachments: files in the person's own Drive. A file is never made twice
 * and never deleted for good, only moved to the trash. No call throws, and nothing is logged.
 */
import { isDriveFileId } from '@/domain/attachments/attachment';
import { err, ok } from '@/domain/result';
import { isFlag, isRecord, isText } from '@/shared/lib/json-guards';

import { getFile, putFile } from './attachment-exchanges';
import { createAttachmentFolder } from './attachment-folder';
import type { DriveResult } from './drive-port';
import {
  createDriveRequest,
  DRIVE_FILES,
  DRIVE_UPLOAD,
  driveAddress,
  type DriveRequestDeps,
  FAILED,
  JSON_HEADER,
  readJson,
  succeeded,
} from './drive-request';

export interface UploadFile {
  /** Made by `newFileId` before the first try and kept for each retry. */
  readonly driveFileId: string;
  /** The id of the row. */
  readonly id: string;
  readonly name: string;
  readonly mediaType: string;
  readonly blob: Blob;
}

export interface AttachmentDrive {
  newFileId(): Promise<DriveResult<string>>;
  folder(): Promise<DriveResult<string>>;
  /** `onProgress` gets the bytes sent so far. After an abort the result is `failed`. */
  upload(
    file: UploadFile,
    onProgress: (sent: number) => void,
    signal: AbortSignal,
  ): Promise<DriveResult<void>>;
  state(id: string): Promise<DriveResult<'there' | 'trashed'>>;
  download(id: string, signal: AbortSignal): Promise<DriveResult<Blob>>;
  /** A file that is already gone counts as trashed. */
  trash(id: string): Promise<DriveResult<void>>;
}

export interface AttachmentDriveDeps extends DriveRequestDeps {
  readonly xhr?: () => XMLHttpRequest;
}

const GONE = { fault: 'gone' } as const;
/** Drive's answer to a second file with the same id: the first one is there. */
const EXISTS = 409;

/** Read through a call: the signal can abort during any wait. */
const gaveUp = (signal: AbortSignal) => signal.aborted;
const fileAddress = (id: string) => `${DRIVE_FILES}/${encodeURIComponent(id)}`;

export function createAttachmentDrive(deps: AttachmentDriveDeps): AttachmentDrive {
  const { fetch: fetchFrom, account, xhr = () => new XMLHttpRequest() } = deps;
  const requests = createDriveRequest(deps);
  const folders = createAttachmentFolder();

  async function send(
    file: UploadFile,
    onProgress: (sent: number) => void,
    signal: AbortSignal,
  ): Promise<DriveResult<void>> {
    // Both before any await: the folder and the file go to the same account.
    const noted = account();
    const drive = requests.forCall();
    const open = (parent: string) =>
      drive.send({
        method: 'POST',
        url: `${DRIVE_UPLOAD}?uploadType=resumable&fields=id`,
        headers: {
          'Content-Type': JSON_HEADER,
          'X-Upload-Content-Type': file.mediaType,
          'X-Upload-Content-Length': String(file.blob.size),
        },
        body: JSON.stringify({
          id: file.driveFileId,
          name: file.name,
          mimeType: file.mediaType,
          parents: [parent],
          appProperties: { attachment: file.id },
        }),
        signal,
      });

    let parent = await folders.find(drive, noted);
    if (!parent.ok) return parent;
    let opened = await open(parent.value);
    // The parent is gone: the kept folder is out of date.
    if (opened.ok && opened.value.status === 404) {
      folders.forget(parent.value);
      parent = await folders.find(drive, noted);
      if (!parent.ok) return parent;
      opened = await open(parent.value);
    }
    if (!opened.ok) return opened;
    if (opened.value.status === EXISTS) return ok(undefined);
    if (!succeeded(opened.value)) return err(drive.faultOf(opened.value));
    const session = driveAddress(opened.value.headers.get('Location'));
    if (session === null) return err(FAILED);

    // Kept over a renewed token, which sends the file again from the start.
    let most = 0;
    const report = (bytes: number) => {
      const next = Math.min(bytes, file.blob.size);
      if (next <= most) return;
      most = next;
      onProgress(next);
    };
    const sent = await drive.sendWith(putFile(xhr, session, file.blob, report, signal));
    if (!sent.ok) return sent;
    if (succeeded(sent.value) || sent.value.status === EXISTS) return ok(undefined);
    // Here a 404 means that the upload session ended, not that the file is gone.
    return err(sent.value.status === 404 ? FAILED : drive.faultOf(sent.value));
  }

  return {
    async newFileId() {
      const drive = requests.forCall();
      const url = `${DRIVE_FILES}/generateIds?count=1&space=drive`;
      const sent = await drive.send({ method: 'GET', url });
      if (!sent.ok) return sent;
      if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
      const body = readJson(sent.value.text);
      const ids: unknown = isRecord(body) ? body.ids : null;
      const id: unknown = Array.isArray(ids) ? ids[0] : null;
      return isText(id) && isDriveFileId(id) ? ok(id) : err(FAILED);
    },
    folder: () => {
      const noted = account();
      return folders.find(requests.forCall(), noted);
    },
    async upload(file, onProgress, signal) {
      if (!isDriveFileId(file.driveFileId) || signal.aborted) return err(FAILED);
      const result = await send(file, onProgress, signal);
      return gaveUp(signal) ? err(FAILED) : result;
    },
    async state(id) {
      if (!isDriveFileId(id)) return err(GONE);
      const drive = requests.forCall();
      const sent = await drive.send({ method: 'GET', url: `${fileAddress(id)}?fields=trashed` });
      if (!sent.ok) return sent;
      if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
      const body = readJson(sent.value.text);
      if (!isRecord(body) || !isFlag(body.trashed)) return err(FAILED);
      return ok(body.trashed ? 'trashed' : 'there');
    },
    async download(id, signal) {
      if (!isDriveFileId(id)) return err(GONE);
      const drive = requests.forCall();
      const url = `${fileAddress(id)}?alt=media`;
      const sent = await drive.sendWith(getFile(fetchFrom, url, signal));
      if (signal.aborted) return err(FAILED);
      if (!sent.ok) return sent;
      return succeeded(sent.value) ? ok(sent.value.blob) : err(drive.faultOf(sent.value));
    },
    async trash(id) {
      if (!isDriveFileId(id)) return ok(undefined);
      const drive = requests.forCall();
      const sent = await drive.send({
        method: 'PATCH',
        url: `${fileAddress(id)}?fields=trashed`,
        headers: { 'Content-Type': JSON_HEADER },
        body: JSON.stringify({ trashed: true }),
      });
      if (!sent.ok) return sent;
      if (succeeded(sent.value) || sent.value.status === 404) return ok(undefined);
      return err(drive.faultOf(sent.value));
    },
  };
}
