/**
 * A stand-in for Google, for the browser test only. What it remembers is kept by account, so that
 * tests running side by side never see each other's.
 */
export const FAKE_PATH = '/fake-google/';
/** Made-up test values: they open nothing. */
export const CLIENT_ID = 'e2e-client-id.apps.googleusercontent.test';
export const CLIENT_SECRET = 'e2e-made-up-client-secret';

const DRIVE = 'https://www.googleapis.com/auth/drive';
const BASE_SCOPES = 'openid https://www.googleapis.com/auth/userinfo.email';

export interface Account {
  /** How many codes were swapped for a new grant. */
  grants: number;
  /** Every access token handed out, a grant or a refresh each. */
  accessTokens: string[];
  revokes: number;
  /** While true, a refresh is answered `invalid_grant`. A new grant ends it. */
  expired: boolean;
}

const accounts = new Map<string, Account>();

function accountOf(email: string): Account {
  const known = accounts.get(email) ?? {
    grants: 0,
    accessTokens: [],
    revokes: 0,
    expired: false,
  };
  accounts.set(email, known);
  return known;
}

const reply = (body: unknown, status = 200) => Response.json(body, { status });

function idToken(email: string): string {
  const part = (value: unknown) =>
    btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const claims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: 4_000_000_000 };
  const payload = { ...claims, sub: `sub-of-${email}`, email };
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part(payload)}.${part('unchecked')}`;
}

/** The token address: a code or a refresh token, each of which names its account. */
function token(form: URLSearchParams): Response {
  if (form.get('client_id') !== CLIENT_ID || form.get('client_secret') !== CLIENT_SECRET) {
    return reply({ error: 'invalid_client' }, 401);
  }
  const isCode = form.get('grant_type') === 'authorization_code';
  const [kind, choice, ...rest] = (form.get(isCode ? 'code' : 'refresh_token') ?? '').split(':');
  if (kind !== (isCode ? 'code' : 'refresh')) return reply({ error: 'invalid_grant' }, 400);
  const email = rest.join(':');
  const account = accountOf(email);
  if (isCode) {
    account.grants += 1;
    account.expired = false;
  } else if (account.expired) {
    return reply({ error: 'invalid_grant' }, 400);
  }
  const accessToken = `ya29.e2e-${crypto.randomUUID()}`;
  account.accessTokens.push(accessToken);
  const drive = choice === 'partial' ? `${DRIVE}.appdata` : `${DRIVE}.appdata ${DRIVE}.file`;
  return reply({
    access_token: accessToken,
    expires_in: 3599,
    scope: `${BASE_SCOPES} ${drive}`,
    token_type: 'Bearer',
    id_token: idToken(email),
    ...(isCode ? { refresh_token: `refresh:${choice ?? ''}:${email}` } : {}),
  });
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/** The account page: who, and what that person does there. */
function accountPage(url: URL): Response {
  const keep = ['redirect_uri', 'state']
    .map((name) => {
      const value = escape(url.searchParams.get(name) ?? '');
      return `<input type="hidden" name="${name}" value="${value}">`;
    })
    .join('');
  const hint = escape(url.searchParams.get('login_hint') ?? '');
  return new Response(
    `<!doctype html><title>Fake Google</title><h1>Fake Google</h1>
<form action="${FAKE_PATH}answer">${keep}
<label>Account <input name="account" value="${hint}" required></label>
<button name="choice" value="allow">Allow</button>
<button name="choice" value="refuse" formnovalidate>Refuse</button>
<button name="choice" value="partial">Allow without one Drive permission</button>
</form>`,
    { headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
}

function answerPage(url: URL): Response {
  const back = new URL(url.searchParams.get('redirect_uri') ?? '');
  const choice = url.searchParams.get('choice') ?? '';
  back.searchParams.set('state', url.searchParams.get('state') ?? '');
  if (choice === 'refuse') back.searchParams.set('error', 'access_denied');
  else back.searchParams.set('code', `code:${choice}:${url.searchParams.get('account') ?? ''}`);
  return Response.redirect(back.href, 302);
}

/** Lets a test read an account, and with POST end its grant. */
function control(request: Request, url: URL): Response {
  const account = accountOf(url.searchParams.get('account') ?? '');
  if (request.method === 'POST') account.expired = true;
  return reply(account);
}

export async function fakeGoogle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  switch (url.pathname.slice(FAKE_PATH.length)) {
    case 'authorize':
      return accountPage(url);
    case 'answer':
      return answerPage(url);
    case 'control':
      return control(request, url);
    case 'token':
      return token(new URLSearchParams(await request.text()));
    case 'userinfo':
      return reply({ error: 'invalid_token' }, 401);
    case 'revoke': {
      const revoked = new URLSearchParams(await request.text()).get('token') ?? '';
      const [kind, , ...rest] = revoked.split(':');
      if (kind !== 'refresh') return reply({ error: 'invalid_token' }, 400);
      accountOf(rest.join(':')).revokes += 1;
      return reply({});
    }
    default:
      return reply({ error: 'not_found' }, 404);
  }
}
