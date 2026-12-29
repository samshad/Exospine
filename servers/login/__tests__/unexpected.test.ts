import { describe, expect, it } from 'vitest';
import { createLoginHandler, type LoginEnv } from '../handler';
import { captureConsole, leaksIn } from './helpers/logs';
import {
  callbackPath,
  CLEARED_LOGIN,
  cookiesOf,
  createServer,
  fullEnv,
  LOGIN,
  locationOf,
  ORIGIN,
  refresh,
  signIn,
  signOut,
  start,
  type Server,
} from './helpers/server';

const BOOM = 'boom-private-detail';

/** Settings that throw when read: nothing on the way expects that. */
function explodingEnv(): LoginEnv {
  return new Proxy(fullEnv(), {
    get: () => {
      throw new Error(BOOM);
    },
  });
}

/** The same server, with a clock that throws. */
function withBrokenClock(server: Server, path: string, cookie = '') {
  const handler = createLoginHandler({
    ...server.deps,
    now: () => {
      throw new Error(BOOM);
    },
  });
  const request = new Request(ORIGIN + path, { headers: cookie ? { Cookie: cookie } : {} });
  return handler(request, fullEnv(), server.waitUntil);
}

async function expectGeneric500(response: Response, lines: unknown[][]) {
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain(BOOM);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(lines).toHaveLength(1);
  expect(leaksIn(lines, [BOOM])).toEqual([]);
}

function expectFailed(response: Response, lines: unknown[][]) {
  expect(locationOf(response).href).toBe(`${ORIGIN}/overview?sign-in=failed`);
  expect(cookiesOf(response)[LOGIN]?.attributes).toEqual(CLEARED_LOGIN);
  expect(lines).toHaveLength(1);
  expect(leaksIn(lines, [BOOM])).toEqual([]);
}

describe('an unexpected throw', () => {
  it('gives a generic 500 on start when the clock throws', async () => {
    const lines = captureConsole();
    await expectGeneric500(await withBrokenClock(createServer(), '/auth/start'), lines);
  });

  it('gives failed on callback when the clock throws', async () => {
    const server = createServer();
    const { state, loginCookie } = await start(server);
    const lines = captureConsole();
    const path = callbackPath({ state, code: '4/auth-code' });
    expectFailed(await withBrokenClock(server, path, `${LOGIN}=${loginCookie}`), lines);
  });

  it('gives failed on callback when reading the settings throws', async () => {
    const server = createServer();
    const { state, loginCookie } = await start(server);
    const lines = captureConsole();
    const response = await server.send(callbackPath({ state, code: '4/auth-code' }), {
      cookies: { [LOGIN]: loginCookie },
      env: explodingEnv(),
    });
    expectFailed(response, lines);
  });

  it('gives a generic 500 on start when reading the settings throws', async () => {
    const lines = captureConsole();
    const response = await createServer().send('/auth/start', { env: explodingEnv() });
    await expectGeneric500(response, lines);
  });

  it.each([
    ['refresh', refresh],
    ['sign-out', signOut],
  ])('gives a generic 500 on %s when reading the settings throws', async (_name, call) => {
    const server = createServer();
    const { session } = await signIn(server);
    const lines = captureConsole();
    await expectGeneric500(await call(server, session, { env: explodingEnv() }), lines);
  });

  it('gives a generic 500 on sign-out when waitUntil throws', async () => {
    const server = createServer();
    const { session } = await signIn(server);
    const lines = captureConsole();
    const request = new Request(`${ORIGIN}/auth/sign-out`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `__Host-exospine-session=${session}` },
    });
    const response = await server.handler(request, fullEnv(), () => {
      throw new Error(BOOM);
    });
    await expectGeneric500(response, lines);
  });
});
