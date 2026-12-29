import { answer } from './answers';
import { revokeToken } from './google';
import type { RouteCall } from './handler';
import { clearedCookie, openCookie, SESSION_COOKIE } from './sealed-cookie';

/** `POST /auth/sign-out`: clears the cookie at once and revokes at Google behind the answer. */
export async function signOut({ request, deps, secrets, waitUntil }: RouteCall): Promise<Response> {
  const token = await openCookie(request, SESSION_COOKIE, secrets.key);
  if (token !== null) waitUntil(revokeToken(deps, token));
  return answer(204, { cookies: [clearedCookie(SESSION_COOKIE)] });
}
