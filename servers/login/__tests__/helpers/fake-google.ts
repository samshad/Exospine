/** A stand-in for Google's token, user info and revoke addresses, shaped as its docs say. */
import { afterEach, expect } from 'vitest';
import type { GoogleEndpoints } from '../../google';

export const ENDPOINTS: GoogleEndpoints = {
  authorize: 'https://accounts.google.test/o/oauth2/v2/auth',
  token: 'https://oauth2.google.test/token',
  userInfo: 'https://openidconnect.google.test/v1/userinfo',
  revoke: 'https://oauth2.google.test/revoke',
};

export const CLIENT_ID = 'client-id-7351.apps.googleusercontent.test';
export const CLIENT_SECRET = 'GOCSPX-fake-client-secret';
export const EMAIL = 'ada.lovelace@example.com';
export const SUBJECT = '108431226590017733211';
export const DRIVE_APPDATA = 'https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';
const EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';
export const GRANTED = `openid ${EMAIL_SCOPE} ${DRIVE_APPDATA} ${DRIVE_FILE}`;

/** Text a network fault carries, none of which may reach a log. */
export const FAULT_MESSAGE =
  'fetch https://oauth2.google.test/token?code=leaky failed for leak@example.com ya29.leaked-token';

type Endpoint = 'token' | 'userInfo' | 'revoke';

export interface GoogleCall {
  endpoint: Endpoint;
  url: URL;
  method: string;
  headers: Headers;
  form: URLSearchParams;
  signal: AbortSignal | undefined;
}

export type Reply = (call: GoogleCall) => Response | Promise<Response>;

export function answer(status: number, body: unknown): Reply {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
}

export const unreadable: Reply = () => new Response('<html>Bad gateway', { status: 200 });

export const fault: Reply = () => Promise.reject(new TypeError(FAULT_MESSAGE));

/** Never answers; gives up only when the caller's signal does. */
export const silence: Reply = ({ signal }) =>
  new Promise<Response>((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      reject(signal.reason as Error);
    });
  });

export function idToken(claims: Record<string, unknown> = {}): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = {
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    sub: SUBJECT,
    email: EMAIL,
    exp: 4_000_000_000,
    ...claims,
  };
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part(payload)}.${part('unchecked')}`;
}

/** The token answer. A property set to `undefined` is left out of the JSON. */
export function tokenBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    access_token: 'ya29.access-token-value',
    expires_in: 1234,
    scope: GRANTED,
    token_type: 'Bearer',
    id_token: idToken(),
    ...overrides,
  };
}

const firstToken: Reply = (call) =>
  answer(
    200,
    tokenBody(
      call.form.get('grant_type') === 'authorization_code'
        ? { refresh_token: '1//refresh-token-one' }
        : {},
    ),
  )(call);

/** Addresses asked for that are not Google's. The server may swallow the throw, so keep them. */
const strays: string[] = [];
afterEach(() => {
  expect(strays).toEqual([]);
});

export function createFakeGoogle() {
  const calls: GoogleCall[] = [];
  const replies: Record<Endpoint, Reply> = {
    token: firstToken,
    userInfo: answer(200, { sub: SUBJECT, email: EMAIL }),
    revoke: answer(200, {}),
  };
  const fakeFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const endpoint = (['token', 'userInfo', 'revoke'] as const).find(
      (name) => ENDPOINTS[name] === url.origin + url.pathname,
    );
    if (endpoint === undefined) {
      strays.push(request.url);
      throw new Error(`Unknown address: ${request.url}`);
    }
    const call: GoogleCall = {
      endpoint,
      url,
      method: request.method,
      headers: request.headers,
      form: new URLSearchParams(await request.text()),
      signal: init?.signal ?? (input instanceof Request ? input.signal : undefined),
    };
    calls.push(call);
    return replies[endpoint](call);
  };
  const callsTo = (endpoint: Endpoint) => calls.filter((call) => call.endpoint === endpoint);
  return { fetch: fakeFetch, calls, callsTo, replies };
}
