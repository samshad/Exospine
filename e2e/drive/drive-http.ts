/**
 * The HTTP face of the fake Drive (Drive v3, the app folder). Every request a context makes to
 * `https://www.googleapis.com` is answered here; none leaves the machine.
 */
import type { BrowserContext, Request, Route } from '@playwright/test';

import type { DriveOp, DriveStore, FileMetadata, StoredFile } from './drive-store';

export const DRIVE_ORIGIN = 'https://www.googleapis.com';

interface Answer {
  status: number;
  body?: string;
  headers?: Record<string, string>;
}

const json = (value: unknown, status = 200): Answer => ({
  status,
  body: JSON.stringify(value),
  headers: { 'content-type': 'application/json' },
});

const fault = (status: number, reason = 'backendError'): Answer =>
  json({ error: { code: status, message: reason, errors: [{ reason }] } }, status);

function resource(file: StoredFile) {
  const { text, ...rest } = file;
  return { ...rest, size: String(Buffer.byteLength(text)) };
}

/** `multipart/related`: a part of metadata, then the content. */
function parts(body: string, contentType: string): { metadata: FileMetadata; text: string } {
  const boundary = /boundary="?([^";]+)"?/.exec(contentType)?.[1];
  if (boundary === undefined) throw new Error(`Not multipart: ${contentType}`);
  const [first, second] = body
    .split(`--${boundary}`)
    .slice(1, -1)
    .map((part) => part.slice(part.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, ''));
  if (first === undefined || second === undefined) throw new Error('Two parts were expected');
  return { metadata: JSON.parse(first) as FileMetadata, text: second };
}

interface Upload {
  id: string | null;
  metadata: FileMetadata;
}

export interface FakeDriveOptions {
  /** Files in one answer of a list: small, so that pages are really followed. */
  pageSize?: number;
  /** Told of each request once the fake's answer has gone out. */
  answered?: (request: Request) => void;
}

function opOf(method: string, url: URL): DriveOp {
  if (method === 'DELETE') return 'delete';
  if (method === 'PATCH') return 'update';
  if (method === 'POST') return 'create';
  if (method === 'PUT') return url.searchParams.has('update') ? 'update' : 'create';
  return url.pathname.endsWith('/files') ? 'list' : 'download';
}

export function driveHandler(store: DriveStore, options: FakeDriveOptions = {}) {
  const { pageSize = 2, answered } = options;
  const uploads = new Map<string, Upload>();

  function list(url: URL): Answer {
    if (url.searchParams.get('spaces') !== 'appDataFolder') return fault(403, 'forbidden');
    const all = [...store.files.values()];
    const from = Number(url.searchParams.get('pageToken') ?? '0');
    const size = Math.min(pageSize, Number(url.searchParams.get('pageSize') ?? pageSize));
    const next = from + size < all.length ? { nextPageToken: String(from + size) } : {};
    return json({ files: all.slice(from, from + size).map(resource), ...next });
  }

  function write(request: Request, url: URL, id: string | null): Answer {
    const type = request.headers()['content-type'] ?? '';
    const body = request.postDataBuffer()?.toString('utf8') ?? '';
    const uploadType = url.searchParams.get('uploadType');
    if (request.method() === 'PUT') {
      const upload = uploads.get(url.searchParams.get('upload_id') ?? '');
      if (upload === undefined) return fault(404, 'notFound');
      return written(upload.id, upload.metadata, body);
    }
    if (uploadType === 'resumable') {
      const key = `up-${String(uploads.size + 1)}`;
      uploads.set(key, { id, metadata: (body ? JSON.parse(body) : {}) as FileMetadata });
      const next = new URL(url);
      next.searchParams.set('upload_id', key);
      if (id !== null) next.searchParams.set('update', '1');
      return { status: 200, headers: { location: next.href } };
    }
    if (uploadType === 'multipart') {
      const { metadata, text } = parts(body, type);
      return written(id, metadata, text);
    }
    return written(id, (body ? JSON.parse(body) : {}) as FileMetadata, null);
  }

  function written(id: string | null, metadata: FileMetadata, text: string | null): Answer {
    // As Drive with the app folder's scope alone: a file anywhere else is refused.
    if (id === null && metadata.parents?.join() !== 'appDataFolder') {
      return fault(403, 'insufficientFilePermissions');
    }
    const file =
      id === null ? store.create(metadata, text ?? '') : store.update(id, metadata, text);
    return file === null ? fault(404, 'notFound') : json(resource(file));
  }

  function answer(request: Request, url: URL, op: DriveOp): Answer {
    const token = request.headers().authorization ?? '';
    if (!token.startsWith('Bearer ya29.e2e-') || store.refused.has(token)) {
      return fault(401, 'authError');
    }
    const planned = store.takeFault(op);
    if (planned !== undefined) {
      if (planned.status === 401) store.refused.add(token);
      // Drive says 404 of a file that is gone, so it is gone here too.
      if (planned.status === 404 && op === 'update') {
        store.files.delete(url.pathname.split('/files/')[1] ?? '');
      }
      return fault(planned.status, planned.reason);
    }
    const path = /^\/(?:upload\/)?drive\/v3\/files(?:\/([^/]+))?$/.exec(url.pathname);
    if (path === null) return fault(400, `unknownPath ${url.pathname}`);
    const id = path[1] === undefined ? null : decodeURIComponent(path[1]);
    if (op === 'create' || op === 'update') return write(request, url, id);
    if (op === 'list') return list(url);
    const file = store.files.get(id ?? '');
    if (file === undefined) return fault(404, 'notFound');
    if (op === 'delete') {
      store.files.delete(file.id);
      return { status: 204 };
    }
    if (url.searchParams.get('alt') !== 'media') return json(resource(file));
    return { status: 200, body: file.text, headers: { 'content-type': 'application/json' } };
  }

  return async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const op = opOf(request.method(), url);
    const id = url.pathname.split('/files/')[1] ?? '';
    const name = store.files.get(id)?.name ?? '';
    const { status, body, headers } = answer(request, url, op);
    store.log.push(`${op} ${String(status)} ${name}`);
    await store.passHold(op, name);
    await route.fulfill({
      status,
      body: body ?? '',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'location, retry-after',
        ...headers,
      },
    });
    answered?.(request);
  };
}

/** From now on this context's Drive is the store. */
export async function routeDrive(
  context: BrowserContext,
  store: DriveStore,
  options?: FakeDriveOptions,
): Promise<void> {
  await context.route(`${DRIVE_ORIGIN}/**`, driveHandler(store, options));
}
