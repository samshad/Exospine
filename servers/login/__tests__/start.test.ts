import { describe, expect, it } from 'vitest';
import { CLIENT_ID, DRIVE_APPDATA, DRIVE_FILE, ENDPOINTS } from './helpers/fake-google';
import {
  cookiesOf,
  createServer,
  LOGIN,
  LOGIN_ATTRIBUTES,
  ORIGIN,
  readable,
  SESSION,
  start,
} from './helpers/server';

describe('GET /auth/start', () => {
  it('redirects to the Google authorize address without calling Google', async () => {
    const server = createServer();
    const { target } = await start(server);
    expect(target.origin + target.pathname).toBe(ENDPOINTS.authorize);
    expect(server.google.calls).toEqual([]);
  });

  it('sends exactly the sign-in parameters', async () => {
    const { target, state, challenge } = await start(createServer());
    const { scope, ...rest } = Object.fromEntries(target.searchParams);
    expect(rest).toEqual({
      client_id: CLIENT_ID,
      redirect_uri: `${ORIGIN}/auth/callback`,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'select_account consent',
      code_challenge_method: 'S256',
      state,
      code_challenge: challenge,
    });
    expect(scope?.split(' ').sort()).toEqual(['openid', 'email', DRIVE_APPDATA, DRIVE_FILE].sort());
    expect(state.length).toBeGreaterThan(0);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('builds the redirect address from the origin of the request', async () => {
    const { target } = await start(createServer(), { base: 'http://localhost:4174' });
    expect(target.searchParams.get('redirect_uri')).toBe('http://localhost:4174/auth/callback');
  });

  it.each([1, 254])('passes a hint of %i characters on as login_hint', async (length) => {
    const hint = 'h'.repeat(length);
    const { target } = await start(createServer(), {}, `?hint=${hint}`);
    expect(target.searchParams.get('login_hint')).toBe(hint);
  });

  it.each([0, 255])('ignores a hint of %i characters', async (length) => {
    const { target } = await start(createServer(), {}, `?hint=${'h'.repeat(length)}`);
    expect(target.searchParams.has('login_hint')).toBe(false);
  });

  it('sets the sealed five-minute login cookie with exactly these attributes', async () => {
    const { response, loginCookie } = await start(createServer());
    expect(cookiesOf(response)[LOGIN]?.attributes).toEqual(LOGIN_ATTRIBUTES);
    expect(loginCookie.startsWith('v1.')).toBe(true);
  });

  it('makes a new state, challenge and cookie each time', async () => {
    const server = createServer();
    const first = await start(server);
    const second = await start(server);
    expect(second.state).not.toBe(first.state);
    expect(second.challenge).not.toBe(first.challenge);
    expect(second.loginCookie).not.toBe(first.loginCookie);
  });

  it('keeps the state unreadable in the login cookie', async () => {
    const { state, loginCookie } = await start(createServer());
    expect(readable(loginCookie)).not.toContain(state);
  });

  it('leaves the session cookie alone', async () => {
    const response = await createServer().send('/auth/start', {
      cookies: { [SESSION]: 'v1.an-older-session' },
    });
    expect(Object.keys(cookiesOf(response))).toEqual([LOGIN]);
  });
});
