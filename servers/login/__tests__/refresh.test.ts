import { describe, expect, it } from 'vitest';
import {
  answer,
  CLIENT_ID,
  CLIENT_SECRET,
  EMAIL,
  fault,
  silence,
  SUBJECT,
  tokenBody,
  unreadable,
  type Reply,
} from './helpers/fake-google';
import {
  CLEARED_SESSION,
  cookiesOf,
  cookieValue,
  createServer,
  fullEnv,
  ORIGIN,
  OTHER_KEY,
  refresh,
  SESSION,
  SESSION_ATTRIBUTES,
  signIn,
  start,
  tamper,
  type Server,
} from './helpers/server';

async function signedIn(server: Server = createServer()) {
  const { session } = await signIn(server);
  server.google.calls.length = 0;
  return { server, session };
}

const sentTokens = (server: Server) =>
  server.google.callsTo('token').map((call) => call.form.get('refresh_token'));

describe('POST /auth/refresh: who may ask', () => {
  const foreign = [
    ['missing', null],
    ['the text null', 'null'],
    ['another site', 'https://evil.example'],
    ['another scheme', 'http://exospine.app'],
    ['another port', 'https://exospine.app:8443'],
  ] as const;

  it.each(foreign)('answers 403 when Origin is %s', async (_name, origin) => {
    const { server, session } = await signedIn();
    const response = await refresh(server, session, { origin });
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(server.google.calls).toEqual([]);
  });

  it.each(foreign)('answers 403, not 401, with no cookie and Origin %s', async (_n, origin) => {
    const response = await refresh(createServer(), undefined, { origin });
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each<[string, (server: Server) => Promise<string | undefined>]>([
    ['there is no session cookie', () => Promise.resolve(undefined)],
    ['the cookie was changed', async (server) => tamper((await signedIn(server)).session)],
    ['the cookie is cut short', async (server) => (await signedIn(server)).session.slice(0, -5)],
    ['the cookie is garbage', () => Promise.resolve('v1.not-a-sealed-value')],
    ['the cookie has no sealed form', () => Promise.resolve('%%%')],
    [
      'the cookie was sealed with another key',
      async (server) => {
        const env = fullEnv({ SESSION_KEY: OTHER_KEY });
        const { session } = await signIn(server, { env });
        server.google.calls.length = 0;
        return session;
      },
    ],
    ['the login cookie value stands in it', async (server) => (await start(server)).loginCookie],
  ])('answers 401 and clears the cookie when %s', async (_name, make) => {
    const server = createServer();
    const response = await refresh(server, await make(server));
    expect(response.status).toBe(401);
    expect(cookiesOf(response)[SESSION]?.attributes).toEqual(CLEARED_SESSION);
    expect(server.google.calls).toEqual([]);
  });
});

describe('POST /auth/refresh: with a session', () => {
  it('asks Google for a new access token with the refresh token', async () => {
    const { server, session } = await signedIn();
    await refresh(server, session);
    const [call] = server.google.callsTo('token');
    expect(call?.method).toBe('POST');
    expect(Object.fromEntries(call?.form ?? [])).toEqual({
      grant_type: 'refresh_token',
      refresh_token: '1//refresh-token-one',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    });
  });

  it('answers 200 with exactly the token, lifetime, email and account id', async () => {
    const { server, session } = await signedIn();
    const response = await refresh(server, session);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      accessToken: 'ya29.access-token-value',
      expiresIn: 1234,
      email: EMAIL,
      accountId: SUBJECT,
    });
  });

  it('sends the cookie again for 400 days', async () => {
    const { server, session } = await signedIn();
    const response = await refresh(server, session);
    expect(cookiesOf(response)[SESSION]?.attributes).toEqual(SESSION_ATTRIBUTES);
  });

  it('keeps the old refresh token when Google sends no new one', async () => {
    const { server, session } = await signedIn();
    const next = cookieValue(await refresh(server, session), SESSION);
    await refresh(server, next);
    expect(sentTokens(server)).toEqual(['1//refresh-token-one', '1//refresh-token-one']);
  });

  it('uses the new refresh token when Google sends one', async () => {
    const { server, session } = await signedIn();
    server.google.replies.token = answer(200, tokenBody({ refresh_token: '1//refresh-two' }));
    const next = cookieValue(await refresh(server, session), SESSION);
    await refresh(server, next);
    expect(sentTokens(server)).toEqual(['1//refresh-token-one', '1//refresh-two']);
  });

  it('answers 401 and clears the cookie on invalid_grant', async () => {
    const { server, session } = await signedIn();
    server.google.replies.token = answer(400, { error: 'invalid_grant' });
    const response = await refresh(server, session);
    expect(response.status).toBe(401);
    expect(cookiesOf(response)[SESSION]?.attributes).toEqual(CLEARED_SESSION);
  });

  it.each<[string, Reply]>([
    ['answers 500', answer(500, { error: 'internal_failure' })],
    ['answers 429', answer(429, { error: 'rate_limit_exceeded' })],
    ['answers another 400 error', answer(400, { error: 'invalid_client' })],
    ['cannot be reached', fault],
    ['answers unreadable JSON', unreadable],
    ['answers 200 without an access token', answer(200, tokenBody({ access_token: undefined }))],
  ])('answers 502 and keeps the cookie when Google %s', async (_name, reply) => {
    const { server, session } = await signedIn();
    server.google.replies.token = reply;
    const response = await refresh(server, session);
    expect(response.status).toBe(502);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.concurrent(
    'answers 502 and keeps the cookie when Google stays silent for 10 seconds',
    async () => {
      const { server, session } = await signedIn();
      server.google.replies.token = silence;
      const before = performance.now();
      const response = await refresh(server, session, { origin: ORIGIN });
      expect(response.status).toBe(502);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(performance.now() - before).toBeGreaterThan(9_500);
      expect(performance.now() - before).toBeLessThan(15_000);
    },
    30_000,
  );
});
