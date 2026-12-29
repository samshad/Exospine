/** The Worker entry (#859): only `/auth/` is the login server's, the rest stays plain files. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';

// Stubbed before the entry loads, so it cannot keep a way to the real network.
const network = vi.hoisted(() => {
  const spy = vi.fn(() => Promise.reject(new Error('No network in this test')));
  vi.stubGlobal('fetch', spy);
  return spy;
});

afterEach(() => {
  expect(network).not.toHaveBeenCalled();
});

const ORIGIN = 'https://exospine.app';
const BODY = '<!doctype html><title>the app</title>';

async function call(path: string) {
  const asset = new Response(BODY, {
    status: 203,
    headers: { 'content-type': 'text/html; charset=utf-8', etag: '"asset-1"' },
  });
  const assets = vi.fn((_request: Request) => Promise.resolve(asset));
  const env = {
    ASSETS: { fetch: assets },
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    SESSION_KEY: Buffer.alloc(32, 7).toString('base64'),
  };
  const request = new Request(`${ORIGIN}${path}`);
  const response = await worker.fetch(request, env, { waitUntil: vi.fn() });
  return { request, response, asset, assets };
}

describe('the login Worker entry', () => {
  it.each(['/no-such-file.js', '/accounts', '/authors'])(
    'hands %s to the app files and answers with what they answer',
    async (path) => {
      const { request, response, asset, assets } = await call(path);

      expect(assets).toHaveBeenCalledOnce();
      expect(assets.mock.calls[0]?.[0]).toBe(request);
      expect(response).toBe(asset);
      expect(response.status).toBe(203);
      expect([...response.headers]).toEqual([
        ['content-type', 'text/html; charset=utf-8'],
        ['etag', '"asset-1"'],
      ]);
      expect(await response.text()).toBe(BODY);
    },
  );

  it('keeps an unknown /auth/ address and answers it as not found', async () => {
    const { response, assets } = await call('/auth/no-such-page');

    expect(response.status).toBe(404);
    expect(assets).not.toHaveBeenCalled();
  });
});
