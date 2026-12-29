import { describe, expect, it } from 'vitest';
import {
  answer,
  fault,
  idToken,
  silence,
  tokenBody,
  unreadable,
  type Reply,
} from './helpers/fake-google';
import { createServer, refresh, signIn } from './helpers/server';

/** A refresh whose token answer carries this ID token, with user info naming someone else. */
async function refreshWith(idTokenValue: string | undefined, userInfo?: Reply) {
  const server = createServer();
  const { session } = await signIn(server);
  server.google.replies.token = answer(200, tokenBody({ id_token: idTokenValue }));
  server.google.replies.userInfo =
    userInfo ?? answer(200, { sub: 'info-subject', email: 'info@example.com' });
  server.google.calls.length = 0;
  return { server, response: await refresh(server, session) };
}

const fromUserInfo = { accountId: 'info-subject', email: 'info@example.com' };

describe('who the refresh answer names', () => {
  it('takes the account id and email from the ID token', async () => {
    const token = idToken({ sub: 'token-subject', email: 'token@example.com' });
    const { server, response } = await refreshWith(token);
    expect(await response.json()).toMatchObject({
      accountId: 'token-subject',
      email: 'token@example.com',
    });
    expect(server.google.callsTo('userInfo')).toEqual([]);
  });

  it.each([
    ['is for another client', idToken({ aud: 'someone-else', sub: 'x', email: 'x@example.com' })],
    ['is missing', undefined],
  ])('asks user info when the ID token %s', async (_name, token) => {
    const { server, response } = await refreshWith(token);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject(fromUserInfo);
    const [call] = server.google.callsTo('userInfo');
    expect(call?.headers.get('authorization')).toBe('Bearer ya29.access-token-value');
  });

  it.each<[string, Reply]>([
    ['answers 500', answer(500, {})],
    ['answers 401', answer(401, { error: 'invalid_token' })],
    ['cannot be reached', fault],
    ['answers unreadable JSON', unreadable],
    ['names nobody', answer(200, {})],
  ])('answers 502 without a cookie when user info then %s', async (_name, userInfo) => {
    const { response } = await refreshWith(undefined, userInfo);
    expect(response.status).toBe(502);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.concurrent(
    'answers 502 without a cookie when user info stays silent for 10 seconds',
    async () => {
      const before = performance.now();
      const { server, response } = await refreshWith(undefined, silence);
      expect(server.google.callsTo('userInfo')).toHaveLength(1);
      expect(response.status).toBe(502);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(performance.now() - before).toBeGreaterThan(9_500);
      expect(performance.now() - before).toBeLessThan(15_000);
    },
    30_000,
  );
});
