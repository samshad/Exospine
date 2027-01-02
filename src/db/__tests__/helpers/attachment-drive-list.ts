/** `files.list` of the stand-in: the terms of `q` and the `orderBy` that the client uses. */
import type { Stored } from './attachment-drive-google';

export const FOLDER_TYPE = 'application/vnd.google-apps.folder';

const MARK = /appProperties has \{\s*key\s*=\s*'([^']*)'\s+and\s+value\s*=\s*'([^']*)'\s*\}/;

/** A term on `appProperties` that cannot be read finds nothing. */
function hasMark(file: Stored, q: string): boolean {
  if (!q.includes('appProperties')) return true;
  const [, key, value] = MARK.exec(q) ?? [];
  return key !== undefined && file.appProperties[key] === value;
}

export function listed(files: Iterable<Stored>, q: string, order: string): Stored[] {
  const found = [...files].filter(
    (f) =>
      !(/trashed\s*=\s*false/.test(q) && f.trashed) &&
      hasMark(f, q) &&
      !(q.includes(FOLDER_TYPE) && f.mimeType !== FOLDER_TYPE),
  );
  if (order.startsWith('createdTime'))
    found.sort((a, b) => a.createdTime.localeCompare(b.createdTime));
  if (order.includes('desc')) found.reverse();
  return found;
}
