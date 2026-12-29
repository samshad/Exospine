import { AUTH_PATHS } from '../../src/shared/lib/login-contract';
import type { LoginDeps, Secrets } from './handler';
import { asRecord, fromBase64Url } from './sealed-cookie';

export interface GoogleEndpoints {
  authorize: string;
  token: string;
  userInfo: string;
  revoke: string;
}

/** Without both of these there is no sync. */
export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.file',
];
export const SCOPES = ['openid', 'email', ...DRIVE_SCOPES];

/** How long Google gets to answer a call, its body included. */
const TIMEOUT_MS = 10_000;

export interface Tokens {
  accessToken: string;
  expiresIn: number;
  refreshToken: string | null;
  idToken: string | null;
  scope: string;
}

export type TokenResult =
  { kind: 'tokens'; tokens: Tokens } | { kind: 'invalid-grant' } | { kind: 'failure' };

export interface Identity {
  email: string;
  accountId: string;
}

export function redirectUri(url: URL): string {
  return url.origin + AUTH_PATHS.callback;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** `null` for no connection, a timeout or a body that is not a JSON object. */
async function call(
  deps: LoginDeps,
  address: string,
  init: RequestInit,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  try {
    const response = await deps.fetch(address, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = asRecord(await response.json());
    return body && { status: response.status, body };
  } catch {
    return null;
  }
}

function form(fields: Record<string, string>): RequestInit {
  return { method: 'POST', body: new URLSearchParams(fields) };
}

export async function requestTokens(
  deps: LoginDeps,
  secrets: Secrets,
  grant: Record<string, string>,
): Promise<TokenResult> {
  const reply = await call(
    deps,
    deps.google.token,
    form({ ...grant, client_id: secrets.clientId, client_secret: secrets.clientSecret }),
  );
  if (reply?.status === 400 && reply.body.error === 'invalid_grant') {
    return { kind: 'invalid-grant' };
  }
  if (reply?.status !== 200) return { kind: 'failure' };
  const accessToken = text(reply.body.access_token);
  const expiresIn = reply.body.expires_in;
  if (accessToken === null || typeof expiresIn !== 'number' || expiresIn <= 0) {
    return { kind: 'failure' };
  }
  return {
    kind: 'tokens',
    tokens: {
      accessToken,
      expiresIn,
      refreshToken: text(reply.body.refresh_token),
      idToken: text(reply.body.id_token),
      scope: text(reply.body.scope) ?? '',
    },
  };
}

function identityOf(claims: Record<string, unknown> | null): Identity | null {
  const email = text(claims?.email);
  const accountId = text(claims?.sub);
  return email === null || accountId === null ? null : { email, accountId };
}

/**
 * The claims of an ID token made for this client. It came straight from Google over TLS, so its
 * signature is not checked.
 */
function idTokenClaims(idToken: string, clientId: string): Record<string, unknown> | null {
  try {
    const payload = fromBase64Url(idToken.split('.')[1] ?? '');
    const claims = asRecord(JSON.parse(new TextDecoder().decode(payload)));
    return claims?.aud === clientId ? claims : null;
  } catch {
    return null;
  }
}

/** Who signed in: from the ID token, else from Google's user info. */
export async function readIdentity(
  deps: LoginDeps,
  tokens: Tokens,
  clientId: string,
): Promise<Identity | null> {
  const fromToken =
    tokens.idToken === null ? null : identityOf(idTokenClaims(tokens.idToken, clientId));
  if (fromToken) return fromToken;
  const reply = await call(deps, deps.google.userInfo, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  });
  return reply?.status === 200 ? identityOf(reply.body) : null;
}

/** Ends the grant at Google. Never rejects: the answer changes nothing. */
export async function revokeToken(deps: LoginDeps, token: string): Promise<void> {
  await call(deps, deps.google.revoke, form({ token }));
}
