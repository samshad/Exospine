/**
 * Stand-ins for `fetch` and `XMLHttpRequest` in front of one small Drive v3, for the real
 * `attachment-drive.ts`. As Google does, it answers only the `fields` a request names, keeps
 * trashed files unless `q` leaves them out, and orders a list only when `orderBy` asks for it.
 */
import { utcMillis } from '@/domain';

import { createAttachmentDrive, type UploadFile } from '../../sync/attachment-drive';
import { DRIVE_ORIGIN } from '../../sync/drive-request';
import { StandInXhr, type Answer } from './attachment-drive-xhr';

export type { Answer };
export const FOLDER_TYPE = 'application/vnd.google-apps.folder';
export const TEXT = 'hello bytes'; // 11 bytes
/** An id with the length and letters of a real Drive id. */
export const gid = (name: string) => `1QaDrive_${name}`.padEnd(33, '0');

export type Step =
  'id' | 'list' | 'make' | 'session' | 'put' | 'state' | 'download' | 'trash' | 'delete';

/** `network`: no answer can be had. `hang`: none comes until the test says so. */
export type Reaction = Answer | 'network' | 'hang' | undefined;

export interface Sent {
  readonly step: Step;
  readonly via: 'fetch' | 'xhr';
  readonly method: string;
  readonly url: URL;
  readonly token: string | null;
  readonly body: unknown;
  readonly init?: RequestInit;
}

export interface Stored {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string;
  trashed: boolean;
  parents: string[];
  appProperties: Record<string, string>;
  content: string;
}

export const uploadFile = (over: Partial<UploadFile> = {}): UploadFile => ({
  driveFileId: gid('drive-id-1'),
  id: 'row-1',
  name: 'Receipt Müller.pdf',
  mediaType: 'application/pdf',
  blob: new Blob([TEXT], { type: 'application/pdf' }),
  ...over,
});

export const stored = (id: string, over: Partial<Stored> = {}): Stored => ({
  id,
  name: id,
  mimeType: 'application/pdf',
  createdTime: '2026-05-01T00:00:00.000Z',
  trashed: false,
  parents: [],
  appProperties: {},
  content: TEXT,
  ...over,
});

export const folderRow = (id: string, over: Partial<Stored> = {}): Stored =>
  stored(id, {
    name: 'Exospine',
    mimeType: FOLDER_TYPE,
    appProperties: { folder: 'attachments' },
    content: '',
    ...over,
  });

const refusal = (code: number, reason: string): Answer => ({
  status: code,
  body: { error: { code, errors: [{ reason }] } },
});

function stepOf(method: string, url: URL): Step {
  if (method === 'DELETE') return 'delete';
  if (url.pathname.startsWith('/upload/')) return method === 'PUT' ? 'put' : 'session';
  if (url.pathname === '/drive/v3/files/generateIds') return 'id';
  if (url.pathname === '/drive/v3/files') return method === 'POST' ? 'make' : 'list';
  if (method === 'PATCH') return 'trash';
  return url.searchParams.get('alt') === 'media' ? 'download' : 'state';
}

const parsed = (body: unknown): unknown =>
  typeof body === 'string' ? (JSON.parse(body) as unknown) : body;

function view(file: Stored, fields: string | null): Record<string, unknown> {
  const names = fields?.match(/\w+/g) ?? ['id', 'name', 'mimeType'];
  return Object.fromEntries(Object.entries(file).filter(([key]) => names.includes(key)));
}

export function fakeGoogle(...files: Stored[]) {
  const store = new Map(files.map((file) => [file.id, file]));
  const sent: Sent[] = [];
  const xhrs: StandInXhr[] = [];
  const pending = new Map<string, Omit<Stored, 'content' | 'createdTime' | 'trashed'>>();
  const react: Partial<Record<Step, (nth: number) => Reaction>> = {};
  const held: (() => void)[] = [];
  const session = { account: 'account-1' as string | undefined, signedOut: false };
  const freshAsked: boolean[] = [];
  let made = 0;

  function normal(step: Step, url: URL, method: string, body: unknown): Answer {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    const file = store.get(id);
    const fields = url.searchParams.get('fields');
    const missing = refusal(404, 'notFound');
    if (step === 'id') return { status: 200, body: { ids: [gid('drive-id-new')], space: 'drive' } };
    if (step === 'list') {
      const q = url.searchParams.get('q') ?? '';
      const found = [...store.values()].filter(
        (f) =>
          !(/trashed\s*=\s*false/.test(q) && f.trashed) &&
          !(q.includes('appProperties has') && f.appProperties.folder !== 'attachments') &&
          !(q.includes(FOLDER_TYPE) && f.mimeType !== FOLDER_TYPE),
      );
      const order = url.searchParams.get('orderBy') ?? '';
      if (order.startsWith('createdTime'))
        found.sort((a, b) => a.createdTime.localeCompare(b.createdTime));
      if (order.includes('desc')) found.reverse();
      const files = found.map((f) => view(f, fields));
      return { status: 200, body: { files, incompleteSearch: false } };
    }
    if (step === 'make') {
      const meta = body as Partial<Stored>;
      made += 1;
      const row = stored(gid(`made-${String(made)}`), { ...meta, content: '' });
      store.set(row.id, row);
      return { status: 200, body: view(row, fields) };
    }
    if (step === 'session') {
      const meta = body as Stored;
      if (store.has(meta.id)) return refusal(409, 'fileIdInUse');
      if (meta.parents.some((parent) => !store.has(parent))) return missing;
      const upload = `session-${String(pending.size + 1)}`;
      pending.set(upload, meta);
      const location = `${DRIVE_ORIGIN}/upload/drive/v3/files?uploadType=resumable&upload_id=${upload}`;
      return { status: 200, headers: { location } };
    }
    if (step === 'put') {
      const meta = pending.get(url.searchParams.get('upload_id') ?? '');
      if (meta === undefined) return missing;
      if (store.has(meta.id)) return refusal(409, 'fileIdInUse');
      const row = stored(meta.id, { ...meta, content: body as string });
      store.set(row.id, row);
      return { status: 200, body: view(row, fields) };
    }
    if (file === undefined) return missing;
    if (method === 'DELETE') {
      store.delete(id);
      return { status: 204 };
    }
    if (step === 'trash') Object.assign(file, body);
    return { status: 200, body: view(file, fields) };
  }

  function record(entry: Omit<Sent, 'step'>): Reaction {
    const step = stepOf(entry.method, entry.url);
    sent.push({ ...entry, step });
    return react[step]?.(sent.filter((s) => s.step === step).length);
  }

  async function standInFetch(address: string, init: RequestInit): Promise<Response> {
    const request = new Request(address, init);
    const url = new URL(request.url);
    const body = parsed(init.body);
    const token = request.headers.get('authorization');
    const reaction = record({ via: 'fetch', method: request.method, url, token, body, init });
    const signal = init.signal;
    const gone = () => new DOMException('Aborted', 'AbortError');
    if (signal?.aborted === true) throw gone();
    if (reaction === 'network') throw new TypeError('Failed to fetch');
    if (reaction === 'hang')
      await new Promise<void>((resolve, reject) => {
        held.push(resolve);
        signal?.addEventListener('abort', () => {
          reject(gone());
        });
      });
    const answer =
      typeof reaction === 'object' ? reaction : normal(stepOf(request.method, url), url, '', body);
    const { status, headers } = answer;
    const file = store.get(url.pathname.split('/').pop() ?? '');
    if (status === 200 && file !== undefined && url.searchParams.get('alt') === 'media')
      return new Response(file.content, { headers: { 'content-type': file.mimeType } });
    const text = answer.body === undefined ? null : JSON.stringify(answer.body);
    return new Response(text, {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
  }

  function handlePut(xhr: StandInXhr, blob: Blob) {
    void blob.text().then((content) => {
      const url = new URL(xhr.url);
      const { method, authorization: token } = xhr;
      const reaction = record({ via: 'xhr', method, url, token, body: content });
      if (xhr.done || reaction === 'hang') return;
      if (reaction === 'network') {
        xhr.drop();
        return;
      }
      xhr.progress(4);
      xhr.progress(xhr.size);
      xhr.reply(reaction ?? normal('put', url, method, content));
    });
  }

  const drive = createAttachmentDrive({
    fetch: standInFetch,
    token: (options) => {
      freshAsked.push(options?.fresh === true);
      const token = options?.fresh === true ? 'tok-2' : 'tok-1';
      return Promise.resolve(session.signedOut ? null : token);
    },
    account: () => session.account,
    now: () => utcMillis(Date.now()),
    xhr: () => {
      const xhr = new StandInXhr(handlePut);
      xhrs.push(xhr);
      return xhr as unknown as XMLHttpRequest;
    },
  });

  return {
    drive,
    store,
    sent,
    xhrs,
    react,
    session,
    freshAsked,
    /** Lets every held `fetch` answer. */
    release: () => {
      for (const answer of held.splice(0)) answer();
    },
    of: (step: Step) => sent.filter((s) => s.step === step),
    steps: () => sent.map((s) => s.step),
  };
}

export type FakeGoogle = ReturnType<typeof fakeGoogle>;

export const never = () => new AbortController().signal;
export const quiet = () => undefined;
