/**
 * What the app and the login server (`servers/login/`) agree on. The server imports this file by a
 * relative path, so keep it free of imports and of browser-only code.
 */

/** The four addresses the server answers. */
export const AUTH_PATHS = {
  start: '/auth/start',
  callback: '/auth/callback',
  refresh: '/auth/refresh',
  signOut: '/auth/sign-out',
} as const;

/** The parameter that carries the outcome back to the app. */
export const SIGN_IN_PARAM = 'sign-in';

/** How a sign-in ended. */
export type SignInOutcome = 'ok' | 'cancelled' | 'failed' | 'scopes';

/** The body of a 200 answer to a refresh. */
export interface RefreshAnswer {
  accessToken: string;
  expiresIn: number;
  email: string;
  accountId: string;
}
