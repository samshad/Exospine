import { describe, expect, it } from 'vitest';
import {
  answer,
  DRIVE_APPDATA,
  DRIVE_FILE,
  fault,
  GRANTED,
  silence,
  tokenBody,
  unreadable,
  type Reply,
} from './helpers/fake-google';
import { captureConsole } from './helpers/logs';
import {
  callbackPath,
  CLEARED_LOGIN,
  cookiesOf,
  createServer,
  envWithout,
  fullEnv,
  LOGIN,
  locationOf,
  ORIGIN,
  SECRET_NAMES,
  SESSION,
  signIn,
  start,
  tamper,
  type SendOptions,
  type Server,
} from './helpers/server';

interface Return {
  /** The query Google comes back with, from the state sent at start. */
  query?: (state: string) => Record<string, string>;
  /** The login cookie sent back; `null` sends none. */
  cookie?: (value: string) => string | null;
  env?: SendOptions['env'];
  later?: number;
}

/** Starts, comes back as described, with an older session cookie in the browser. */
async function comeBack(server: Server, how: Return = {}) {
  const { state, loginCookie } = await start(server);
  server.clock.time += how.later ?? 0;
  const query = how.query?.(state) ?? { state, code: '4/auth-code' };
  const sent = how.cookie ? how.cookie(loginCookie) : loginCookie;
  const cookies: Record<string, string> = { [SESSION]: 'v1.an-older-session' };
  if (sent !== null) cookies[LOGIN] = sent;
  return server.send(callbackPath(query), { cookies, ...(how.env && { env: how.env }) });
}

/** A way out that is not a sign-in: login cookie cleared, session cookie untouched. */
function expectEnding(response: Response, outcome: 'cancelled' | 'failed' | 'scopes') {
  expect(locationOf(response).href).toBe(`${ORIGIN}/overview?sign-in=${outcome}`);
  const cookies = cookiesOf(response);
  expect(Object.keys(cookies)).toEqual([LOGIN]);
  expect(cookies[LOGIN]?.attributes).toEqual(CLEARED_LOGIN);
}

describe('GET /auth/callback without a sign-in', () => {
  it.each([
    ['access_denied', 'cancelled'],
    ['server_error', 'failed'],
  ] as const)('turns error=%s into %s', async (error, outcome) => {
    const server = createServer();
    expectEnding(await comeBack(server, { query: (state) => ({ state, error }) }), outcome);
    expect(server.google.calls).toEqual([]);
  });

  it('says cancelled for access_denied even after the login cookie has expired', async () => {
    const server = createServer();
    const query = (state: string) => ({ state, error: 'access_denied' });
    expectEnding(await comeBack(server, { query, later: 301_000 }), 'cancelled');
    expect(server.google.calls).toEqual([]);
  });

  it.each<[string, Return]>([
    ['the state is missing', { query: () => ({ code: '4/auth-code' }) }],
    ['the state is wrong', { query: () => ({ state: 'not-it', code: '4/auth-code' }) }],
    ['the state is empty', { query: () => ({ state: '', code: '4/auth-code' }) }],
    ['there is no login cookie', { cookie: () => null }],
    ['the login cookie was changed', { cookie: tamper }],
    ['the login cookie is older than 5 minutes', { later: 301_000 }],
  ])('fails, and does not call Google, when %s', async (_name, how) => {
    const server = createServer();
    expectEnding(await comeBack(server, how), 'failed');
    expect(server.google.calls).toEqual([]);
  });

  it('accepts a login cookie just inside 5 minutes', async () => {
    const response = await comeBack(createServer(), { later: 299_000 });
    expect(locationOf(response).href).toBe(`${ORIGIN}/overview?sign-in=ok`);
  });

  it('fails when the session cookie is sent as the login cookie', async () => {
    const server = createServer();
    const { session } = await signIn(server);
    server.google.calls.length = 0;
    expectEnding(await comeBack(server, { cookie: () => session }), 'failed');
    expect(server.google.calls).toEqual([]);
  });

  it('fails when there is no code', async () => {
    const response = await comeBack(createServer(), { query: (state) => ({ state }) });
    expectEnding(response, 'failed');
  });

  it.each<[string, Reply]>([
    ['sends no refresh token', answer(200, tokenBody())],
    ['answers 400', answer(400, { error: 'invalid_grant' })],
    ['answers 500', answer(500, { error: 'internal_failure' })],
    ['cannot be reached', fault],
    ['answers unreadable JSON', unreadable],
  ])('fails when the token address %s', async (_name, reply) => {
    const server = createServer();
    server.google.replies.token = reply;
    expectEnding(await comeBack(server), 'failed');
  });

  it('fails, not scopes, with neither a refresh token nor a Drive permission', async () => {
    const server = createServer();
    const scope = GRANTED.split(' ')
      .filter((granted) => granted !== DRIVE_APPDATA && granted !== DRIVE_FILE)
      .join(' ');
    server.google.replies.token = answer(200, tokenBody({ scope }));
    expectEnding(await comeBack(server), 'failed');
  });

  it.concurrent(
    'fails when the token address stays silent for 10 seconds',
    async () => {
      const server = createServer();
      server.google.replies.token = silence;
      const before = performance.now();
      expectEnding(await comeBack(server), 'failed');
      expect(performance.now() - before).toBeGreaterThan(9_500);
      expect(performance.now() - before).toBeLessThan(15_000);
    },
    30_000,
  );

  it.each([
    ['the app data permission', [DRIVE_APPDATA]],
    ['the file permission', [DRIVE_FILE]],
    ['both Drive permissions', [DRIVE_APPDATA, DRIVE_FILE]],
  ])('ends in scopes without %s', async (_name, refused) => {
    const server = createServer();
    const scope = GRANTED.split(' ')
      .filter((granted) => !refused.includes(granted))
      .join(' ');
    server.google.replies.token = answer(200, tokenBody({ refresh_token: '1//r', scope }));
    expectEnding(await comeBack(server), 'scopes');
  });

  it.each(SECRET_NAMES)('fails and logs only the name when %s is missing', async (name) => {
    const lines = captureConsole();
    expectEnding(await comeBack(createServer(), { env: envWithout(name) }), 'failed');
    expect(lines).toEqual([[name]]);
  });

  it('fails when SESSION_KEY is not 32 bytes', async () => {
    const env = fullEnv({ SESSION_KEY: Buffer.alloc(16, 1).toString('base64') });
    expectEnding(await comeBack(createServer(), { env }), 'failed');
  });
});
