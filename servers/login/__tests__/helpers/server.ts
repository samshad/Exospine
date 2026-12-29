/** The login server under test, with the few things a browser would do to it. */
import { expect } from 'vitest';
import { createLoginHandler, type LoginEnv } from '../../handler';
import { CLIENT_ID, CLIENT_SECRET, createFakeGoogle, ENDPOINTS } from './fake-google';

export const ORIGIN = 'https://exospine.app';
export const LOGIN = '__Host-exospine-login';
export const SESSION = '__Host-exospine-session';
export const SESSION_KEY = Buffer.alloc(32, 7).toString('base64');
export const OTHER_KEY = Buffer.alloc(32, 9).toString('base64');
export const SECRET_NAMES = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_KEY'] as const;

export const LOGIN_ATTRIBUTES = {
  httponly: '',
  secure: '',
  path: '/',
  samesite: 'lax',
  'max-age': '300',
};
export const SESSION_ATTRIBUTES = {
  ...LOGIN_ATTRIBUTES,
  samesite: 'strict',
  'max-age': '34560000',
};
export const CLEARED_LOGIN = { ...LOGIN_ATTRIBUTES, 'max-age': '0' };
export const CLEARED_SESSION = { ...SESSION_ATTRIBUTES, 'max-age': '0' };

export function fullEnv(overrides: LoginEnv = {}): LoginEnv {
  return {
    GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
    SESSION_KEY,
    ...overrides,
  };
}

export function envWithout(name: (typeof SECRET_NAMES)[number]): LoginEnv {
  return Object.fromEntries(Object.entries(fullEnv()).filter(([key]) => key !== name));
}

export interface SendOptions {
  method?: string;
  cookies?: Record<string, string>;
  /** `null` sends no `Origin` header. */
  origin?: string | null;
  env?: LoginEnv;
  base?: string;
}

export function createServer() {
  const google = createFakeGoogle();
  const clock = { time: Date.UTC(2026, 5, 15, 12) };
  const work: Promise<unknown>[] = [];
  const deps = { fetch: google.fetch, now: () => clock.time, google: ENDPOINTS };
  const handler = createLoginHandler(deps);
  const waitUntil = (promise: Promise<unknown>) => {
    work.push(promise);
  };

  function send(path: string, options: SendOptions = {}): Promise<Response> {
    const { method = 'GET', cookies = {}, origin = null, env = fullEnv() } = options;
    const headers = new Headers();
    const cookie = Object.entries(cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
    if (cookie !== '') headers.set('Cookie', cookie);
    if (origin !== null) headers.set('Origin', origin);
    const request = new Request((options.base ?? ORIGIN) + path, { method, headers });
    // A `Request` that dropped these would make every cookie and origin test pass for nothing.
    if (request.headers.get('cookie') !== (cookie || null)) throw new Error('Cookie dropped');
    if (request.headers.get('origin') !== origin) throw new Error('Origin dropped');
    return handler(request, env, waitUntil);
  }

  return { google, clock, work, deps, handler, waitUntil, send };
}

export type Server = ReturnType<typeof createServer>;

export interface SetCookie {
  value: string;
  attributes: Record<string, string>;
}

export function cookiesOf(response: Response): Record<string, SetCookie> {
  const cookies: Record<string, SetCookie> = {};
  for (const line of response.headers.getSetCookie()) {
    const [pair = '', ...rest] = line.split(';');
    const at = pair.indexOf('=');
    const attributes: Record<string, string> = {};
    for (const part of rest) {
      const [name = '', value = ''] = part.trim().split('=');
      attributes[name.toLowerCase()] = value.toLowerCase();
    }
    const name = pair.slice(0, at);
    if (name in cookies) throw new Error(`Cookie ${name} set twice`);
    cookies[name] = { value: pair.slice(at + 1), attributes };
  }
  return cookies;
}

export function cookieValue(response: Response, name: string): string {
  const cookie = cookiesOf(response)[name];
  if (!cookie?.value) throw new Error(`No ${name} cookie on a ${String(response.status)} answer`);
  return cookie.value;
}

export function locationOf(response: Response): URL {
  expect(response.status).toBeGreaterThanOrEqual(300);
  expect(response.status).toBeLessThan(400);
  const location = response.headers.get('location');
  if (location === null) throw new Error('No Location header');
  return new URL(location, ORIGIN);
}

export async function start(server: Server, options: SendOptions = {}, query = '') {
  const response = await server.send(`/auth/start${query}`, options);
  const target = locationOf(response);
  return {
    response,
    target,
    state: target.searchParams.get('state') ?? '',
    challenge: target.searchParams.get('code_challenge') ?? '',
    loginCookie: cookieValue(response, LOGIN),
  };
}

export function callbackPath(query: Record<string, string>): string {
  return `/auth/callback?${new URLSearchParams(query).toString()}`;
}

/** Start, then come back from Google with a code. */
export async function signIn(server: Server, options: SendOptions = {}) {
  const started = await start(server, options);
  const response = await server.send(callbackPath({ state: started.state, code: '4/auth-code' }), {
    ...options,
    cookies: { [LOGIN]: started.loginCookie },
  });
  return { ...started, response, session: cookieValue(response, SESSION) };
}

export function post(server: Server, path: string, session?: string, options: SendOptions = {}) {
  const cookies: Record<string, string> = session === undefined ? {} : { [SESSION]: session };
  return server.send(path, {
    method: 'POST',
    cookies,
    origin: options.base ?? ORIGIN,
    ...options,
  });
}

export const refresh = (server: Server, session?: string, options?: SendOptions) =>
  post(server, '/auth/refresh', session, options);

export const signOut = (server: Server, session?: string, options?: SendOptions) =>
  post(server, '/auth/sign-out', session, options);

/** Changes one character in the middle of a sealed value. */
export function tamper(value: string): string {
  const at = Math.floor(value.length / 2);
  return value.slice(0, at) + (value[at] === 'A' ? 'B' : 'A') + value.slice(at + 1);
}

/** The value as it stands and with each dot-separated part decoded, to look for plain text. */
export function readable(value: string): string {
  const parts = value.split('.').map((part) => Buffer.from(part, 'base64url').toString('latin1'));
  return [value, ...parts, Buffer.from(value, 'base64url').toString('latin1')].join('\n');
}
