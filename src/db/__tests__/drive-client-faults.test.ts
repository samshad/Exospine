// @vitest-environment node
import type { UtcMillis } from '@/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDriveClient } from '../sync/drive-client';
import type { DriveRequestDeps } from '../sync/drive-request';

const jsonResponse = (body: unknown, status: number, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const NOW = () => 1_700_000_000_000 as UtcMillis;
const TOK = () => Promise.resolve('tok');
const SAME = () => 'account-1';

afterEach(() => {
  vi.useRealTimers();
});

describe('drive-client fault mapping (§6, Boss-Man #11)', () => {
  it('on 401 asks once for a fresh token; succeeds on retry, or returns signed-out if still 401', async () => {
    const token = vi.fn<DriveRequestDeps['token']>((opts) =>
      Promise.resolve(opts?.fresh ? 'tok-fresh' : 'tok-old'),
    );
    let attempt = 0;
    const client = createDriveClient({
      fetch: (url, init) => {
        const req = new Request(url, init);
        attempt += 1;
        if (attempt === 1) {
          expect(req.headers.get('authorization')).toBe('Bearer tok-old');
          return Promise.resolve(new Response('unauthorized', { status: 401 }));
        }
        expect(req.headers.get('authorization')).toBe('Bearer tok-fresh');
        return Promise.resolve(new Response('hello-data', { status: 200 }));
      },
      token,
      account: SAME,
      now: NOW,
    });

    expect(await client.download('f1')).toEqual({ ok: true, value: 'hello-data' });
    expect(token).toHaveBeenNthCalledWith(1);
    expect(token).toHaveBeenNthCalledWith(2, { fresh: true });

    const token2 = vi.fn<DriveRequestDeps['token']>(() => Promise.resolve('tok-bad'));
    const failing = createDriveClient({
      fetch: () => Promise.resolve(new Response('unauthorized', { status: 401 })),
      token: token2,
      account: SAME,
      now: NOW,
    });
    expect(await failing.download('f1')).toEqual({ ok: false, error: { fault: 'signed-out' } });
    expect(token2).toHaveBeenCalledTimes(2);
  });

  it('returns signed-out without calling fetch when token() returns null', async () => {
    const fetchSpy = vi.fn();
    const client = createDriveClient({
      fetch: fetchSpy,
      token: () => Promise.resolve(null),
      account: SAME,
      now: NOW,
    });
    expect(await client.download('f1')).toEqual({ ok: false, error: { fault: 'signed-out' } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('maps 5xx, 429, and 403 quota/dailyLimitExceeded to busy and parses Retry-After', async () => {
    const make = (res: Response) =>
      createDriveClient({ fetch: () => Promise.resolve(res), token: TOK, account: SAME, now: NOW });

    expect(
      await make(new Response('err', { status: 503, headers: { 'retry-after': '12' } })).download(
        'f',
      ),
    ).toEqual({ ok: false, error: { fault: 'busy', retryAfterMs: 12_000 } });
    expect(await make(new Response('err', { status: 500 })).download('f')).toEqual({
      ok: false,
      error: { fault: 'busy' },
    });
    expect(
      await make(
        new Response('slow down', { status: 429, headers: { 'retry-after': '5' } }),
      ).download('f'),
    ).toEqual({ ok: false, error: { fault: 'busy', retryAfterMs: 5_000 } });
    expect(
      await make(
        jsonResponse({ error: { errors: [{ reason: 'dailyLimitExceeded' }] } }, 403),
      ).download('f'),
    ).toEqual({ ok: false, error: { fault: 'busy' } });
    expect(
      await make(
        jsonResponse({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 403),
      ).download('f'),
    ).toEqual({ ok: false, error: { fault: 'busy' } });
  });

  it('maps 403 storageQuotaExceeded to full, 404 to gone, and other 403/400 to failed', async () => {
    const make = (res: Response) =>
      createDriveClient({ fetch: () => Promise.resolve(res), token: TOK, account: SAME, now: NOW });

    expect(
      await make(
        jsonResponse({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 403),
      ).download('f'),
    ).toEqual({ ok: false, error: { fault: 'full' } });
    expect(await make(new Response('not found', { status: 404 })).download('f')).toEqual({
      ok: false,
      error: { fault: 'gone' },
    });
    expect(
      await make(jsonResponse({ error: { errors: [{ reason: 'forbidden' }] } }, 403)).download('f'),
    ).toEqual({ ok: false, error: { fault: 'failed' } });
    expect(await make(new Response('bad request', { status: 400 })).download('f')).toEqual({
      ok: false,
      error: { fault: 'failed' },
    });
  });

  it('maps network errors and 60s timeout to offline', async () => {
    const netFail = createDriveClient({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
      token: TOK,
      account: SAME,
      now: NOW,
    });
    expect(await netFail.download('f')).toEqual({ ok: false, error: { fault: 'offline' } });

    vi.useFakeTimers();
    const slow = createDriveClient({
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
      token: TOK,
      account: SAME,
      now: NOW,
    });
    const pending = slow.download('f');
    await vi.advanceTimersByTimeAsync(60_500);
    expect(await pending).toEqual({ ok: false, error: { fault: 'offline' } });
  });
});
