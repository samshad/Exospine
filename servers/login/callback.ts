import { SIGN_IN_PARAM, type SignInOutcome } from '../../src/shared/lib/login-contract';
import { redirect } from './answers';
import { DRIVE_SCOPES, redirectUri, requestTokens } from './google';
import type { RouteCall } from './handler';
import {
  asRecord,
  clearedCookie,
  LOGIN_COOKIE,
  openCookie,
  sealedCookie,
  SESSION_COOKIE,
} from './sealed-cookie';

/**
 * Every way out of the callback: back to Overview (home; a redirect from `/` would drop the reason)
 * with the login cookie cleared.
 */
export function endSignIn(outcome: SignInOutcome, cookies: string[] = []): Response {
  return redirect(`/overview?${SIGN_IN_PARAM}=${outcome}`, [
    clearedCookie(LOGIN_COOKIE),
    ...cookies,
  ]);
}

/** The sealed login cookie's state and verifier, while it has not expired. */
function readLogin(content: string | null, now: number) {
  if (content === null) return null;
  const login = asRecord(JSON.parse(content));
  const state = login?.state;
  const verifier = login?.verifier;
  const expires = login?.expires;
  if (typeof state !== 'string' || typeof verifier !== 'string') return null;
  if (typeof expires !== 'number' || now >= expires) return null;
  return { state, verifier };
}

/** `GET /auth/callback`: checks the state, swaps the code and keeps the refresh token. */
export async function callback({ request, url, deps, secrets }: RouteCall): Promise<Response> {
  const error = url.searchParams.get('error');
  if (error !== null) return endSignIn(error === 'access_denied' ? 'cancelled' : 'failed');
  const login = readLogin(await openCookie(request, LOGIN_COOKIE, secrets.key), deps.now());
  const code = url.searchParams.get('code');
  if (!login || !code || url.searchParams.get('state') !== login.state) return endSignIn('failed');
  const result = await requestTokens(deps, secrets, {
    grant_type: 'authorization_code',
    code,
    code_verifier: login.verifier,
    redirect_uri: redirectUri(url),
  });
  if (result.kind !== 'tokens' || result.tokens.refreshToken === null) return endSignIn('failed');
  const granted = result.tokens.scope.split(' ');
  if (!DRIVE_SCOPES.every((scope) => granted.includes(scope))) return endSignIn('scopes');
  return endSignIn('ok', [
    await sealedCookie(SESSION_COOKIE, result.tokens.refreshToken, secrets.key),
  ]);
}
