/** The Drive API v3 behind `DrivePort`, for the app data folder only. */
import { readDriveName } from '@/domain/sync/drive-files';
import { err, ok } from '@/domain/result';
import { isRecord, isText } from '@/shared/lib/json-guards';
import { newId } from '@/shared/lib/new-id';

import type { DriveFile, DrivePort, DriveProperties, DriveResult } from './drive-port';
import {
  createDriveRequest,
  DRIVE_FILES as FILES,
  DRIVE_UPLOAD as UPLOAD,
  driveAddress,
  type DriveRequestDeps,
  type DriveSender,
  FAILED,
  JSON_HEADER,
  JSON_TYPE,
  readJson,
  succeeded,
} from './drive-request';

const FILE_FIELDS = 'id,name,headRevisionId,createdTime,size,properties';
const LIST_FIELDS = `nextPageToken,incompleteSearch,files(${FILE_FIELDS})`;
const FOLDER = 'appDataFolder';
/** Google's limit for an upload in one request. */
const ONE_REQUEST_BYTES = 5 * 1024 * 1024;

function readProperties(value: unknown): DriveProperties {
  if (!isRecord(value)) return {};
  const texts = Object.entries(value).flatMap(([key, one]) =>
    isText(one) ? [[key, one] as const] : [],
  );
  return Object.fromEntries(texts);
}

/** Null when a field is missing. A file of ours must have a revision. */
function readFile(value: unknown): DriveFile | null {
  if (!isRecord(value)) return null;
  const { id, name, createdTime, headRevisionId, size, properties } = value;
  if (!isText(id) || !isText(name) || !isText(createdTime)) return null;
  if (!isText(headRevisionId) && readDriveName(name) !== null) return null;
  const revision = isText(headRevisionId) ? headRevisionId : '';
  // Drive gives the size as text, and none for a file that is not ours and has no content.
  const bytes = isText(size) ? Number(size) || 0 : 0;
  return { id, name, revision, createdTime, size: bytes, properties: readProperties(properties) };
}

interface Page {
  readonly files: DriveFile[];
  readonly next: string | null;
}

/** Null for anything but a whole, readable page. */
function readPage(text: string): Page | null {
  const body = readJson(text);
  if (!isRecord(body) || body.incompleteSearch === true) return null;
  const listed: unknown = body.files;
  if (!Array.isArray(listed)) return null;
  const files = listed.map(readFile);
  if (!files.every((file) => file !== null)) return null;
  return { files, next: isText(body.nextPageToken) ? body.nextPageToken : null };
}

async function list(drive: DriveSender): Promise<DriveResult<DriveFile[]>> {
  const found = new Map<string, DriveFile>();
  const asked = new Set<string>();
  let token: string | null = null;
  let restarted = false;
  for (;;) {
    const query = new URLSearchParams({ spaces: FOLDER, pageSize: '100', fields: LIST_FIELDS });
    if (token !== null) query.set('pageToken', token);
    const sent = await drive.send({ method: 'GET', url: `${FILES}?${query.toString()}` });
    if (!sent.ok) return sent;
    // Google's rule for a page token it rejects: start again from the first page.
    if (sent.value.status === 400 && token !== null && !restarted) {
      restarted = true;
      token = null;
      found.clear();
      asked.clear();
      continue;
    }
    if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
    const page = readPage(sent.value.text);
    if (!page || (page.next !== null && asked.has(page.next))) return err(FAILED);
    for (const file of page.files) found.set(file.id, file);
    if (page.next === null) return ok([...found.values()]);
    asked.add(page.next);
    token = page.next;
  }
}

/** The file of a finished upload; asked for again when the answer lacks a field. */
async function uploaded(drive: DriveSender, text: string): Promise<DriveResult<DriveFile>> {
  const body = readJson(text);
  const file = readFile(body);
  if (file && file.revision !== '') return ok(file);
  if (!isRecord(body) || !isText(body.id)) return err(FAILED);
  const url = `${FILES}/${encodeURIComponent(body.id)}?fields=${FILE_FIELDS}`;
  const sent = await drive.send({ method: 'GET', url });
  if (!sent.ok) return sent;
  if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
  const again = readFile(readJson(sent.value.text));
  return again && again.revision !== '' ? ok(again) : err(FAILED);
}

async function upload(
  drive: DriveSender,
  method: 'POST' | 'PATCH',
  address: string,
  metadata: Record<string, unknown>,
  text: string,
): Promise<DriveResult<DriveFile>> {
  const about = JSON.stringify({ ...metadata, mimeType: JSON_TYPE });
  const content = new TextEncoder().encode(text);
  const resumable = content.byteLength > ONE_REQUEST_BYTES;
  const kind = resumable ? 'resumable' : 'multipart';
  const url = `${address}?uploadType=${kind}&fields=${FILE_FIELDS}`;

  if (!resumable) {
    const boundary = `exospine-${newId()}`;
    const part = `--${boundary}\r\nContent-Type: ${JSON_HEADER}\r\n\r\n`;
    const body = `${part}${about}\r\n${part}${text}\r\n--${boundary}--`;
    const headers = { 'Content-Type': `multipart/related; boundary=${boundary}` };
    const sent = await drive.send({ method, url, headers, body });
    if (!sent.ok) return sent;
    return succeeded(sent.value)
      ? uploaded(drive, sent.value.text)
      : err(drive.faultOf(sent.value));
  }

  const headers = {
    'Content-Type': JSON_HEADER,
    'X-Upload-Content-Type': JSON_TYPE,
    'X-Upload-Content-Length': String(content.byteLength),
  };
  const opened = await drive.send({ method, url, headers, body: about });
  if (!opened.ok) return opened;
  if (!succeeded(opened.value)) return err(drive.faultOf(opened.value));
  const session = driveAddress(opened.value.headers.get('Location'));
  if (session === null) return err(FAILED);
  const sent = await drive.send({ method: 'PUT', url: session, body: content });
  if (!sent.ok) return sent;
  if (succeeded(sent.value)) return uploaded(drive, sent.value.text);
  // Here a 404 means that the upload session ended, not that the file is gone.
  return err(sent.value.status === 404 ? FAILED : drive.faultOf(sent.value));
}

export function createDriveClient(deps: DriveRequestDeps): DrivePort {
  const requests = createDriveRequest(deps);
  // `forCall` comes before any await, in every method.
  return {
    list: () => list(requests.forCall()),
    async download(id) {
      const drive = requests.forCall();
      const url = `${FILES}/${encodeURIComponent(id)}?alt=media`;
      const sent = await drive.send({ method: 'GET', url });
      if (!sent.ok) return sent;
      return succeeded(sent.value) ? ok(sent.value.text) : err(drive.faultOf(sent.value));
    },
    create: (name, properties, text) =>
      upload(requests.forCall(), 'POST', UPLOAD, { name, parents: [FOLDER], properties }, text),
    update: (id, properties, text) =>
      upload(
        requests.forCall(),
        'PATCH',
        `${UPLOAD}/${encodeURIComponent(id)}`,
        { properties },
        text,
      ),
    async remove(id) {
      const drive = requests.forCall();
      const url = `${FILES}/${encodeURIComponent(id)}`;
      const sent = await drive.send({ method: 'DELETE', url });
      if (!sent.ok) return sent;
      if (succeeded(sent.value) || sent.value.status === 404) return ok(undefined);
      return err(drive.faultOf(sent.value));
    },
  };
}
