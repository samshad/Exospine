import { describe, expect, it } from 'vitest';
import { answer } from './helpers/fake-google';
import {
  callbackPath,
  createServer,
  ORIGIN,
  refresh,
  signIn,
  signOut,
  type Server,
} from './helpers/server';

describe('methods and addresses', () => {
  it.each([
    ['/auth/start', ['POST', 'PUT', 'DELETE']],
    ['/auth/callback', ['POST', 'PUT', 'DELETE']],
    ['/auth/refresh', ['GET', 'PUT', 'DELETE']],
    ['/auth/sign-out', ['GET', 'PUT', 'DELETE']],
  ])('answers 405 to another method on %s', async (path, methods) => {
    const server = createServer();
    for (const method of methods) {
      const response = await server.send(path, { method, origin: ORIGIN });
      expect(response.status, method).toBe(405);
    }
    expect(server.google.calls).toEqual([]);
  });

  it.each(['/auth/', '/auth/unknown', '/auth/start/', '/auth/refresh/more'])(
    'answers 404 to %s',
    async (path) => {
      expect((await createServer().send(path)).status).toBe(404);
    },
  );
});

const KINDS: [string, number, (server: Server) => Promise<Response>][] = [
  ['the start redirect', 302, (server) => server.send('/auth/start')],
  ['the callback redirect', 302, (server) => server.send(callbackPath({ error: 'access_denied' }))],
  ['200', 200, async (server) => refresh(server, (await signIn(server)).session)],
  ['204', 204, (server) => signOut(server)],
  ['401', 401, (server) => refresh(server)],
  ['403', 403, (server) => refresh(server, undefined, { origin: null })],
  ['404', 404, (server) => server.send('/auth/unknown')],
  ['405', 405, (server) => server.send('/auth/start', { method: 'DELETE' })],
  ['500', 500, (server) => server.send('/auth/start', { env: {} })],
  [
    '502',
    502,
    async (server) => {
      const { session } = await signIn(server);
      server.google.replies.token = answer(500, {});
      return refresh(server, session);
    },
  ],
];

describe('headers', () => {
  it.each(KINDS)('are on %s', async (_name, status, make) => {
    const response = await make(createServer());
    if (status === 302) {
      expect(response.status).toBeGreaterThanOrEqual(300);
      expect(response.status).toBeLessThan(400);
    } else {
      expect(response.status).toBe(status);
    }
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    // Neither COOP nor COEP.
    const names = [...response.headers.keys()];
    expect(names.filter((name) => name.startsWith('cross-origin-'))).toEqual([]);
  });
});
