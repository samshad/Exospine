/** The folder in the person's Drive that holds the Attachments. */
import { isDriveFileId } from '@/domain/attachments/attachment';
import { err, ok } from '@/domain/result';
import { APP_NAME } from '@/shared/lib/app-name';
import { isRecord, isText } from '@/shared/lib/json-guards';

import type { DriveResult } from './drive-port';
import {
  DRIVE_FILES,
  type DriveSender,
  FAILED,
  JSON_HEADER,
  readJson,
  succeeded,
} from './drive-request';

const FOLDER_TYPE = 'application/vnd.google-apps.folder';
/** The folder is known by this mark, so the person may rename or move it. */
const MARK = { folder: 'attachments' };
const QUERY = [
  `appProperties has { key='folder' and value='${MARK.folder}' }`,
  `mimeType = '${FOLDER_TYPE}'`,
  'trashed = false',
].join(' and ');

interface Found {
  readonly id: string;
  readonly createdTime: string;
}

function readFound(value: unknown): Found | null {
  if (!isRecord(value)) return null;
  const { id, createdTime } = value;
  return isText(id) && isDriveFileId(id) && isText(createdTime) ? { id, createdTime } : null;
}

/** The oldest folder with the mark, or null when there is none. */
async function search(drive: DriveSender): Promise<DriveResult<string | null>> {
  let oldest: Found | null = null;
  const asked = new Set<string>();
  let page: string | null = null;
  do {
    const query = new URLSearchParams({
      spaces: 'drive',
      q: QUERY,
      pageSize: '100',
      fields: 'nextPageToken,incompleteSearch,files(id,createdTime)',
    });
    if (page !== null) query.set('pageToken', page);
    const sent = await drive.send({ method: 'GET', url: `${DRIVE_FILES}?${query.toString()}` });
    if (!sent.ok) return sent;
    if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
    const body = readJson(sent.value.text);
    if (!isRecord(body) || body.incompleteSearch === true) return err(FAILED);
    const listed: unknown = body.files;
    if (!Array.isArray(listed)) return err(FAILED);
    for (const one of listed.map(readFound)) {
      if (one === null) return err(FAILED);
      if (oldest === null || one.createdTime < oldest.createdTime) oldest = one;
    }
    page = isText(body.nextPageToken) ? body.nextPageToken : null;
    if (page !== null) {
      if (asked.has(page)) return err(FAILED);
      asked.add(page);
    }
  } while (page !== null);
  return ok(oldest?.id ?? null);
}

async function searchOrMake(drive: DriveSender): Promise<DriveResult<string>> {
  const found = await search(drive);
  if (!found.ok) return found;
  if (found.value !== null) return ok(found.value);
  const sent = await drive.send({
    method: 'POST',
    url: `${DRIVE_FILES}?fields=id`,
    headers: { 'Content-Type': JSON_HEADER },
    body: JSON.stringify({ name: APP_NAME, mimeType: FOLDER_TYPE, appProperties: MARK }),
  });
  if (!sent.ok) return sent;
  if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
  const made = readJson(sent.value.text);
  if (!isRecord(made) || !isText(made.id) || !isDriveFileId(made.id)) return err(FAILED);
  return ok(made.id);
}

interface Kept {
  readonly account: string | null;
  readonly search: Promise<DriveResult<string>>;
  id?: string;
}

/** Keeps the folder of one account. Calls at the same time share one search. */
export function createAttachmentFolder() {
  let kept: Kept | null = null;
  return {
    /** `account` is the one `drive` sends for. */
    find(drive: DriveSender, account: string | null | undefined): Promise<DriveResult<string>> {
      if (account === undefined) return searchOrMake(drive);
      if (kept?.account === account) return kept.search;
      const entry: Kept = { account, search: searchOrMake(drive) };
      kept = entry;
      void entry.search.then((result) => {
        if (result.ok) entry.id = result.value;
        else if (kept === entry) kept = null;
      });
      return entry.search;
    },
    /** Drive says that this folder is gone. A newer one that is kept stays. */
    forget(id: string): void {
      if (kept?.id === id) kept = null;
    },
  };
}
