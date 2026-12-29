import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CLIENT_ID, CLIENT_SECRET } from './helpers/fake-google';
import {
  cookiesOf,
  createServer,
  LOGIN,
  CLEARED_LOGIN,
  locationOf,
  ORIGIN,
  readable,
  SESSION,
  SESSION_ATTRIBUTES,
  signIn,
} from './helpers/server';

describe('GET /auth/callback after consent', () => {
  it('swaps the code at the token address with the verifier of this sign-in', async () => {
    const server = createServer();
    const { challenge } = await signIn(server);
    expect(server.google.calls).toHaveLength(1);
    const [call] = server.google.callsTo('token');
    expect(call?.method).toBe('POST');
    expect(call?.headers.get('content-type')).toMatch(/^application\/x-www-form-urlencoded/);
    const { code_verifier: verifier = '', ...form } = Object.fromEntries(call?.form ?? []);
    expect(form).toEqual({
      grant_type: 'authorization_code',
      code: '4/auth-code',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: `${ORIGIN}/auth/callback`,
    });
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(challenge);
  });

  it('sends the redirect address of its own origin to the token address', async () => {
    const server = createServer();
    await signIn(server, { base: 'http://localhost:4174' });
    expect(server.google.callsTo('token')[0]?.form.get('redirect_uri')).toBe(
      'http://localhost:4174/auth/callback',
    );
  });

  it('goes to Overview on its own origin with the outcome ok', async () => {
    const { response } = await signIn(createServer());
    expect(locationOf(response).href).toBe(`${ORIGIN}/overview?sign-in=ok`);
  });

  it('sets the session cookie for 400 days with exactly these attributes', async () => {
    const { response, session } = await signIn(createServer());
    expect(cookiesOf(response)[SESSION]?.attributes).toEqual(SESSION_ATTRIBUTES);
    expect(session.startsWith('v1.')).toBe(true);
  });

  it('keeps the refresh token unreadable in the session cookie', async () => {
    const { session } = await signIn(createServer());
    expect(readable(session)).not.toContain('refresh-token-one');
  });

  it('keeps the verifier unreadable in the login cookie', async () => {
    const server = createServer();
    const { loginCookie } = await signIn(server);
    const verifier = server.google.callsTo('token')[0]?.form.get('code_verifier') ?? '';
    expect(verifier).not.toBe('');
    expect(readable(loginCookie)).not.toContain(verifier);
  });

  it('seals the same refresh token differently each time', async () => {
    const server = createServer();
    const first = await signIn(server);
    const second = await signIn(server);
    expect(second.session).not.toBe(first.session);
  });

  it('clears the login cookie', async () => {
    const { response } = await signIn(createServer());
    expect(cookiesOf(response)[LOGIN]?.attributes).toEqual(CLEARED_LOGIN);
  });
});
