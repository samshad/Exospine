import { describe, expect, it } from 'vitest';
import { answer, fault, silence, type Reply } from './helpers/fake-google';
import {
  CLEARED_SESSION,
  cookiesOf,
  createServer,
  SESSION,
  signIn,
  signOut,
  start,
  tamper,
  type Server,
} from './helpers/server';

async function signedIn(server: Server = createServer()) {
  const { session } = await signIn(server);
  server.google.calls.length = 0;
  return { server, session };
}

function expectSignedOut(response: Response) {
  expect(response.status).toBe(204);
  expect(cookiesOf(response)[SESSION]?.attributes).toEqual(CLEARED_SESSION);
}

describe('POST /auth/sign-out', () => {
  it('answers 204 and clears the cookie while the revoke is still pending', async () => {
    const { server, session } = await signedIn();
    let release = (_response: Response): void => {
      throw new Error('The revoke was never sent');
    };
    server.google.replies.revoke = () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      });
    let settled = false;
    const response = await signOut(server, session);
    expectSignedOut(response);
    expect(server.work).toHaveLength(1);
    void server.work[0]?.then(() => {
      settled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settled).toBe(false);
    release(new Response('{}'));
    await server.work[0];
  });

  it('revokes the refresh token through waitUntil', async () => {
    const { server, session } = await signedIn();
    await signOut(server, session);
    expect(server.work).toHaveLength(1);
    await server.work[0];
    const [call, ...more] = server.google.callsTo('revoke');
    expect(more).toEqual([]);
    expect(call?.method).toBe('POST');
    const sent = call?.form.get('token') ?? call?.url.searchParams.get('token');
    expect(sent).toBe('1//refresh-token-one');
  });

  it.each<[string, Reply]>([
    ['answers 400', answer(400, { error: 'invalid_token' })],
    ['answers 500', answer(500, {})],
    ['cannot be reached', fault],
  ])('ignores it when the revoke %s', async (_name, reply) => {
    const { server, session } = await signedIn();
    server.google.replies.revoke = reply;
    expectSignedOut(await signOut(server, session));
    expect(server.work).toHaveLength(1);
    await expect(server.work[0]).resolves.not.toThrow();
    expect(server.google.callsTo('revoke')).toHaveLength(1);
  });

  it.concurrent(
    'gives a silent revoke up after 10 seconds without failing',
    async () => {
      const { server, session } = await signedIn();
      server.google.replies.revoke = silence;
      const before = performance.now();
      expectSignedOut(await signOut(server, session));
      await server.work[0];
      expect(performance.now() - before).toBeGreaterThan(9_500);
      expect(performance.now() - before).toBeLessThan(15_000);
    },
    30_000,
  );

  it.each<[string, (server: Server) => Promise<string | undefined>]>([
    ['there is no session cookie', () => Promise.resolve(undefined)],
    ['the cookie is garbage', () => Promise.resolve('v1.not-a-sealed-value')],
    ['the cookie was changed', async (server) => tamper((await signedIn(server)).session)],
    ['the login cookie value stands in it', async (server) => (await start(server)).loginCookie],
  ])('revokes nothing and still clears when %s', async (_name, make) => {
    const server = createServer();
    expectSignedOut(await signOut(server, await make(server)));
    await Promise.all(server.work);
    expect(server.google.calls).toEqual([]);
  });

  it.each([
    ['missing', null],
    ['the text null', 'null'],
    ['another site', 'https://evil.example'],
    ['another scheme', 'http://exospine.app'],
    ['another port', 'https://exospine.app:8443'],
  ])('answers 403 and revokes nothing when Origin is %s', async (_name, origin) => {
    const { server, session } = await signedIn();
    for (const cookie of [session, undefined]) {
      const response = await signOut(server, cookie, { origin });
      expect(response.status).toBe(403);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    await Promise.all(server.work);
    expect(server.google.calls).toEqual([]);
  });
});
