// @vitest-environment node
import type { UtcMillis } from '@/domain';
import { describe, expect, it, vi } from 'vitest';

import { createDriveClient } from '../sync/drive-client';
import { DRIVE_ORIGIN, type DriveRequestDeps } from '../sync/drive-request';

const jsonResponse = (body: unknown, status = 200, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const makeClient = (
  handler: (req: Request, init: RequestInit) => Promise<Response> | Response,
  token: DriveRequestDeps['token'] = () => Promise.resolve('tok-1'),
  now: () => UtcMillis = () => 1_700_000_000_000 as UtcMillis,
) => {
  const seen: { req: Request; init: RequestInit }[] = [];
  const client = createDriveClient({
    fetch: async (url, init) => {
      const req = new Request(url, init);
      seen.push({ req, init });
      return handler(req, init);
    },
    token,
    account: () => 'account-1',
    now,
  });
  return { client, seen };
};

// Drive v3 sends these only when the request names them in `fields`. The size is read back after
// a Safety Backup (build plan §10).
const READ = ['size', 'headRevisionId', 'createdTime', 'properties'];
const expectAskedFor = (req: Request | undefined, names: readonly string[] = READ) => {
  const fields = req === undefined ? null : new URL(req.url).searchParams.get('fields');
  for (const name of names)
    expect(fields, req === undefined ? 'no request' : `${req.method} ${req.url}`).toContain(name);
};

describe('drive-client: list, download, create, update, remove, and resumable upload', () => {
  it('lists across two pages (pageSize=100, spaces=appDataFolder), sets security init flags, and maps missing headRevisionId to empty string', async () => {
    const { client, seen } = makeClient((req) => {
      const u = new URL(req.url);
      expect(u.origin).toBe(DRIVE_ORIGIN);
      expect(u.searchParams.get('spaces')).toBe('appDataFolder');
      expect(u.searchParams.get('pageSize')).toBe('100');

      if (!u.searchParams.get('pageToken')) {
        return jsonResponse({
          files: [
            {
              id: 'f1',
              name: 'v1-device-a.json',
              headRevisionId: 'rev-1',
              size: '120',
              createdTime: '2026-01-01T00:00:00Z',
              properties: { epoch: '1' },
            },
          ],
          nextPageToken: 'page-2',
        });
      }
      expect(u.searchParams.get('pageToken')).toBe('page-2');
      return jsonResponse({
        files: [
          {
            id: 'f2',
            name: 'unknown-file.bin',
            size: '7',
            createdTime: '2026-01-02T00:00:00Z',
          },
        ],
      });
    });

    const result = await client.list();
    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: 'f1',
          name: 'v1-device-a.json',
          revision: 'rev-1',
          size: 120,
          createdTime: '2026-01-01T00:00:00Z',
          properties: { epoch: '1' },
        },
        {
          id: 'f2',
          name: 'unknown-file.bin',
          revision: '',
          size: 7,
          createdTime: '2026-01-02T00:00:00Z',
          properties: {},
        },
      ],
    });
    expect(seen).toHaveLength(2);
    for (const { init, req } of seen) {
      expect(init.redirect).toBe('error');
      expect(init.credentials).toBe('omit');
      expect(init.cache).toBe('no-store');
      expect(req.headers.get('authorization')).toBe('Bearer tok-1');
      expectAskedFor(req, [...READ, 'nextPageToken']);
    }
  });

  it('restarts list() once when a pageToken is rejected with 400 (Boss-Man #11)', async () => {
    let calls = 0;
    const { client } = makeClient((req) => {
      calls += 1;
      const u = new URL(req.url);
      if (calls === 1) {
        return jsonResponse({
          files: [
            { id: 'stale', name: 'a', headRevisionId: 'r0', createdTime: '2026-01-01T00:00:00Z' },
          ],
          nextPageToken: 'bad-tok',
        });
      }
      if (calls === 2) {
        expect(u.searchParams.get('pageToken')).toBe('bad-tok');
        return jsonResponse(
          { error: { code: 400, errors: [{ reason: 'invalid', location: 'pageToken' }] } },
          400,
        );
      }
      expect(u.searchParams.get('pageToken')).toBeNull();
      return jsonResponse({
        files: [
          { id: 'fresh', name: 'b', headRevisionId: 'r1', createdTime: '2026-01-02T00:00:00Z' },
        ],
      });
    });

    const result = await client.list();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.map((f) => f.id)).toEqual(['fresh']);
    }
    expect(calls).toBe(3);
  });

  it('uses resumable upload for > 5 MB payloads on create and update', async () => {
    const bigText = 'x'.repeat(5 * 1024 * 1024 + 16);
    const { client, seen } = makeClient((req) => {
      const u = new URL(req.url);
      if (req.method === 'POST' && u.searchParams.get('uploadType') === 'resumable') {
        return new Response(null, {
          status: 200,
          headers: {
            location: `${DRIVE_ORIGIN}/upload/drive/v3/files?uploadType=resumable&upload_id=abc`,
          },
        });
      }
      if (req.method === 'PUT' && u.searchParams.get('upload_id') === 'abc') {
        return jsonResponse({
          id: 'big-1',
          name: 'v1-device-big.json',
          headRevisionId: 'rev-big',
          size: '5242896',
          createdTime: '2026-02-01T00:00:00Z',
          properties: { epoch: '1' },
        });
      }
      return new Response('unexpected', { status: 500 });
    });

    const result = await client.create('v1-device-big.json', { epoch: '1' }, bigText);
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'big-1',
        name: 'v1-device-big.json',
        revision: 'rev-big',
        size: 5 * 1024 * 1024 + 16,
        createdTime: '2026-02-01T00:00:00Z',
        properties: { epoch: '1' },
      },
    });
    expect(seen).toHaveLength(2);
    expect(seen[0]?.req.method).toBe('POST');
    expect(seen[1]?.req.method).toBe('PUT');
  });

  it.each([
    ['a small', 'x'],
    ['a resumable', 'x'.repeat(5 * 1024 * 1024 + 16)],
  ])('asks for every field it reads on %s create and update', async (_name, body) => {
    const { client, seen } = makeClient((req) => {
      const resumable = new URL(req.url).searchParams.get('uploadType') === 'resumable';
      if (resumable && req.method !== 'PUT') {
        const location = `${DRIVE_ORIGIN}/upload/drive/v3/files?upload_id=abc`;
        return new Response(null, { status: 200, headers: { location } });
      }
      const createdTime = '2026-02-01T00:00:00Z';
      return jsonResponse({ id: 'f1', name: 'a', headRevisionId: 'r1', size: '1', createdTime });
    });

    expect((await client.create('a', {}, body)).ok).toBe(true);
    expect((await client.update('f1', {}, body)).ok).toBe(true);

    // The `PUT` of a resumable upload goes to the address the opening request was given.
    const asking = seen.filter(({ req }) => req.method !== 'PUT');
    expect(asking.map(({ req }) => req.method)).toEqual(['POST', 'PATCH']);
    for (const { req } of asking) expectAskedFor(req);
  });

  it('refuses a resumable upload Location on another host with failed', async () => {
    const bigText = 'x'.repeat(5 * 1024 * 1024 + 16);
    const fetchSpy = vi.fn((url: string) => {
      if (url.startsWith(DRIVE_ORIGIN)) {
        return Promise.resolve(
          new Response(null, { status: 200, headers: { location: 'https://evil.example/upload' } }),
        );
      }
      return Promise.reject(new Error('must never call another host'));
    });

    const client = createDriveClient({
      fetch: fetchSpy,
      token: () => Promise.resolve('tok-1'),
      account: () => 'account-1',
      now: () => 1_700_000_000_000 as UtcMillis,
    });

    const result = await client.create('v1-device-big.json', {}, bigText);
    expect(result).toEqual({ ok: false, error: { fault: 'failed' } });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('maps 404 on resumable PUT to failed (not gone) (Boss-Man #11)', async () => {
    const bigText = 'x'.repeat(5 * 1024 * 1024 + 16);
    const { client } = makeClient((req) => {
      if (req.method === 'PATCH' || req.method === 'POST') {
        return new Response(null, {
          status: 200,
          headers: { location: `${DRIVE_ORIGIN}/upload/drive/v3/files?upload_id=gone-session` },
        });
      }
      return new Response('session expired', { status: 404 });
    });

    const result = await client.update('f1', { epoch: '2' }, bigText);
    expect(result).toEqual({ ok: false, error: { fault: 'failed' } });
  });

  it('remove() treats 404 (already gone) as ok', async () => {
    const { client } = makeClient((req) => {
      expect(req.method).toBe('DELETE');
      return new Response('not found', { status: 404 });
    });

    const result = await client.remove('already-deleted');
    expect(result).toEqual({ ok: true, value: undefined });
  });
});
