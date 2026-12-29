import { redirectUri, SCOPES } from './google';
import type { RouteCall } from './handler';
import { redirect } from './answers';
import { LOGIN_COOKIE, sealedCookie, toBase64Url } from './sealed-cookie';

const HINT_MAX_LENGTH = 254;

/** 43 characters, which is also a valid PKCE verifier. */
function randomText(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

/** `GET /auth/start`: off to Google, with the state and verifier sealed in a short cookie. */
export async function start({ url, deps, secrets }: RouteCall): Promise<Response> {
  const state = randomText();
  const verifier = randomText();
  const target = new URL(deps.google.authorize);
  target.search = new URLSearchParams({
    client_id: secrets.clientId,
    redirect_uri: redirectUri(url),
    response_type: 'code',
    scope: SCOPES.join(' '),
    state,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'select_account consent',
  }).toString();
  const hint = url.searchParams.get('hint');
  if (hint !== null && hint.length >= 1 && hint.length <= HINT_MAX_LENGTH) {
    target.searchParams.set('login_hint', hint);
  }
  const expires = deps.now() + LOGIN_COOKIE.maxAge * 1000;
  const content = JSON.stringify({ state, verifier, expires });
  return redirect(target.href, [await sealedCookie(LOGIN_COOKIE, content, secrets.key)]);
}
