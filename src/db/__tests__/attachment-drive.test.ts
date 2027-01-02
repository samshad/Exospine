// @vitest-environment node
/** Build plan §4 and §11 QA2: the real Drive client for Attachments, sending a file. */
import { inspect } from 'node:util';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { DRIVE_ORIGIN } from '../sync/drive-request';
import {
  fakeGoogle,
  folderRow,
  gid,
  never,
  quiet,
  TEXT,
  uploadFile,
} from './helpers/attachment-drive-google';

const OK = { ok: true, value: undefined };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('attachment-drive: a whole upload', () => {
  it('opens a resumable session and sends the whole file in one PUT, with progress up to its size', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    const sentBytes: number[] = [];

    const result = await google.drive.upload(uploadFile(), (n) => sentBytes.push(n), never());

    expect(result).toEqual(OK);
    expect(google.steps()).toEqual(['list', 'session', 'put']);
    const [session] = google.of('session');
    expect(session?.method).toBe('POST');
    expect(session?.url.searchParams.get('uploadType')).toBe('resumable');
    expect(session?.body).toMatchObject({
      id: gid('drive-id-1'),
      name: 'Receipt Müller.pdf',
      mimeType: 'application/pdf',
      parents: [gid('folder-1')],
      appProperties: { attachment: 'row-1' },
    });
    const [put] = google.of('put');
    expect(put).toMatchObject({ via: 'xhr', method: 'PUT', body: TEXT });
    expect(put?.url.searchParams.get('upload_id')).toBe('session-1');
    expect(sentBytes).toContain(4);
    expect(sentBytes.at(-1)).toBe(11);
    expect(sentBytes).toEqual([...sentBytes].sort((a, b) => a - b));
    expect(google.store.get(gid('drive-id-1'))).toMatchObject({ content: TEXT, trashed: false });
  });

  it('sends the token to https://www.googleapis.com only, with no cookies or redirects', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    await google.drive.upload(uploadFile(), quiet, never());

    for (const { url, init, token } of google.sent) {
      expect(url.origin).toBe('https://www.googleapis.com');
      if (init === undefined) continue;
      expect(token).toBe('Bearer tok-1');
      expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', cache: 'no-store' });
    }
    expect(google.xhrs.map((xhr) => xhr.withCredentials)).toEqual([false]);
  });

  it('asks Drive for a new id in the visible space', async () => {
    const google = fakeGoogle();

    expect(await google.drive.newFileId()).toEqual({ ok: true, value: gid('drive-id-new') });
    const [asked] = google.of('id');
    expect(asked?.url.origin).toBe(DRIVE_ORIGIN);
    expect(asked?.url.searchParams.get('space') ?? 'drive').toBe('drive');
  });
});

describe('attachment-drive: never twice', () => {
  const EXISTS = { status: 409, body: { error: { code: 409, errors: [{ reason: 'duplicate' }] } } };

  it.each(['session', 'put'] as const)('409 at the %s counts as done', async (step) => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react[step] = () => EXISTS;

    expect(await google.drive.upload(uploadFile(), quiet, never())).toEqual(OK);
    expect(google.of(step)).toHaveLength(1);
  });

  it('two uploads with the same id both ask with that id, and Drive keeps one file', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));

    expect(await google.drive.upload(uploadFile(), quiet, never())).toEqual(OK);
    expect(await google.drive.upload(uploadFile(), quiet, never())).toEqual(OK);

    const ids = google.of('session').map((s) => (s.body as { id: string }).id);
    expect(ids).toEqual([gid('drive-id-1'), gid('drive-id-1')]);
    expect(google.of('put')).toHaveLength(1);
    expect([...google.store.keys()]).toEqual([gid('folder-1'), gid('drive-id-1')]);
  });
});

describe('attachment-drive: a session address that is not Google', () => {
  it.each([
    ['another host', 'https://evil.example/upload?upload_id=1'],
    ['a look-alike host', 'https://www.googleapis.com.evil.example/upload?upload_id=1'],
    ['plain http', 'http://www.googleapis.com/upload/drive/v3/files?upload_id=1'],
    ['no address at all', null],
  ])('%s: nothing is sent there, and no token either', async (_name, location) => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react.session = () => ({
      status: 200,
      headers: location === null ? {} : { location },
    });

    const result = await google.drive.upload(uploadFile(), quiet, never());

    expect(result).toEqual({ ok: false, error: { fault: 'failed' } });
    expect(google.steps()).toEqual(['list', 'session']);
    expect(google.xhrs.filter((xhr) => xhr.url !== '')).toEqual([]);
  });
});

describe('attachment-drive: nothing in the console', () => {
  const SECRET = 'answer-of-google-7f3a';
  const refused = { status: 403, body: { error: { code: 403, message: SECRET, errors: [] } } };

  it.each([
    ['a good upload', undefined],
    ['a refusal', refused],
    ['a lost connection', 'network' as const],
  ])('%s logs no token, file name or answer', async (_name, reaction) => {
    const logged: unknown[][] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args);
      });

    for (const step of ['session', 'put'] as const) {
      const google = fakeGoogle(folderRow(gid('folder-1')));
      google.react[step] = () => reaction;
      const result = await google.drive.upload(uploadFile(), quiet, never());
      expect(result.ok).toBe(reaction === undefined);
    }

    expect(inspect(logged, { depth: 5 })).not.toMatch(/tok-|Müller|answer-of-google|upload_id/);
  });
});
