import type { RefreshAnswer } from '../../src/shared/lib/login-contract';
import { answer } from './answers';
import { readIdentity, requestTokens } from './google';
import type { RouteCall } from './handler';
import { clearedCookie, openCookie, sealedCookie, SESSION_COOKIE } from './sealed-cookie';

function signedOut(): Response {
  return answer(401, { cookies: [clearedCookie(SESSION_COOKIE)] });
}

/** `POST /auth/refresh`: a new access token, and the session cookie for another 400 days. */
export async function refresh({ request, deps, secrets }: RouteCall): Promise<Response> {
  const token = await openCookie(request, SESSION_COOKIE, secrets.key);
  if (token === null) return signedOut();
  const result = await requestTokens(deps, secrets, {
    grant_type: 'refresh_token',
    refresh_token: token,
  });
  if (result.kind === 'invalid-grant') return signedOut();
  if (result.kind === 'failure') return answer(502);
  const identity = await readIdentity(deps, result.tokens, secrets.clientId);
  if (!identity) return answer(502);
  const { accessToken, expiresIn, refreshToken } = result.tokens;
  const body: RefreshAnswer = { accessToken, expiresIn, ...identity };
  return answer(200, {
    cookies: [await sealedCookie(SESSION_COOKIE, refreshToken ?? token, secrets.key)],
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
