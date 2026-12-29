/**
 * The login server (spec #32): it passes a sign-in to Google and keeps nothing. No log line holds a
 * request, an address, a cookie, a token, an email or an error object.
 */
import { AUTH_PATHS } from '../../src/shared/lib/login-contract';
import { answer } from './answers';
import { callback, endSignIn } from './callback';
import type { GoogleEndpoints } from './google';
import { refresh } from './refresh';
import { importSessionKey } from './sealed-cookie';
import { signOut } from './sign-out';
import { start } from './start';

export interface LoginDeps {
  fetch: typeof fetch;
  now: () => number;
  google: GoogleEndpoints;
}

export interface LoginEnv {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_KEY?: string;
}

export interface Secrets {
  clientId: string;
  clientSecret: string;
  key: CryptoKey;
}

type WaitUntil = (work: Promise<unknown>) => void;

export interface RouteCall {
  request: Request;
  url: URL;
  deps: LoginDeps;
  secrets: Secrets;
  waitUntil: WaitUntil;
}

interface Route {
  method: 'GET' | 'POST';
  run: (call: RouteCall) => Promise<Response>;
}

// Every POST route must come from our own pages.
const ROUTES = new Map<string, Route>([
  [AUTH_PATHS.start, { method: 'GET', run: start }],
  [AUTH_PATHS.callback, { method: 'GET', run: callback }],
  [AUTH_PATHS.refresh, { method: 'POST', run: refresh }],
  [AUTH_PATHS.signOut, { method: 'POST', run: signOut }],
]);

/** The secrets, or the name of the first one that is missing or wrong. */
async function readSecrets(env: LoginEnv): Promise<Secrets | keyof LoginEnv> {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) return 'GOOGLE_CLIENT_ID';
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientSecret) return 'GOOGLE_CLIENT_SECRET';
  const key = await importSessionKey(env.SESSION_KEY?.trim() ?? '');
  if (!key) return 'SESSION_KEY';
  return { clientId, clientSecret, key };
}

/** The callback is a page the person sees, so it never answers with an error page. */
function fault(pathname: string): Response {
  return pathname === AUTH_PATHS.callback ? endSignIn('failed') : answer(500);
}

export function createLoginHandler(deps: LoginDeps) {
  return async (request: Request, env: LoginEnv, waitUntil: WaitUntil): Promise<Response> => {
    const url = new URL(request.url);
    try {
      const route = ROUTES.get(url.pathname);
      if (!route) return answer(404);
      if (request.method !== route.method) {
        return answer(405, { headers: { Allow: route.method } });
      }
      if (route.method === 'POST' && request.headers.get('Origin') !== url.origin) {
        return answer(403);
      }
      const secrets = await readSecrets(env);
      if (typeof secrets === 'string') {
        console.error(secrets);
        return fault(url.pathname);
      }
      return await route.run({ request, url, deps, secrets, waitUntil });
    } catch {
      console.error('Login server: unexpected fault');
      return fault(url.pathname);
    }
  };
}
