import { describe, expect, it } from 'vitest';
import {
  answer,
  CLIENT_ID,
  CLIENT_SECRET,
  EMAIL,
  fault,
  GRANTED,
  idToken,
  silence,
  SUBJECT,
  tokenBody,
  unreadable,
  type Reply,
} from './helpers/fake-google';
import { captureConsole, leaksIn } from './helpers/logs';
import {
  callbackPath,
  createServer,
  envWithout,
  fullEnv,
  LOGIN,
  ORIGIN,
  refresh,
  SECRET_NAMES,
  SESSION,
  SESSION_KEY,
  signIn,
  signOut,
  start,
  tamper,
  type Server,
} from './helpers/server';

const PRIVATE = [
  '4/auth-code',
  '1//refresh-token-one',
  'ya29.',
  EMAIL,
  SUBJECT,
  idToken(),
  CLIENT_ID,
  CLIENT_SECRET,
  SESSION_KEY,
  'leak@example.com',
  'code=leaky',
];

/** One sign-in attempt whose token call gets this reply; returns what must stay private. */
async function attempt(server: Server, reply: Reply, query: Record<string, string> = {}) {
  const { state, challenge, loginCookie } = await start(server);
  server.google.replies.token = reply;
  await server.send(callbackPath({ state, code: '4/auth-code', ...query }), {
    cookies: { [LOGIN]: loginCookie },
  });
  const verifiers = server.google.calls.map((call) => call.form.get('code_verifier') ?? '');
  return [state, challenge, loginCookie, ...verifiers];
}

/** Every path through the server: happy, refused, failing and broken. */
async function walkEveryPath(): Promise<string[]> {
  const server = createServer();
  const seen: string[] = [];
  const good = server.google.replies.token;
  const failures: Reply[] = [
    fault,
    unreadable,
    silence,
    answer(400, { error: 'invalid_grant' }),
    answer(500, {}),
  ];
  const noDrive = tokenBody({ refresh_token: '1//refresh-token-one', scope: 'openid' });
  for (const reply of [good, ...failures, answer(200, tokenBody()), answer(200, noDrive)]) {
    seen.push(...(await attempt(server, reply)));
  }
  seen.push(...(await attempt(server, good, { error: 'access_denied' })));
  seen.push(...(await attempt(server, good, { error: 'other' })));
  seen.push(...(await attempt(server, good, { state: 'wrong-state-value' })));

  server.google.replies.token = good;
  const { session } = await signIn(server);
  seen.push(session);
  for (const reply of [good, ...failures]) {
    server.google.replies.token = reply;
    await refresh(server, session);
  }
  server.google.replies.token = answer(200, tokenBody({ id_token: undefined, scope: GRANTED }));
  for (const reply of [fault, unreadable, silence, answer(500, {})]) {
    server.google.replies.userInfo = reply;
    await refresh(server, session);
  }
  await refresh(server, tamper(session));
  await refresh(server, session, { origin: 'https://evil.example' });
  for (const reply of [answer(200, {}), answer(500, {}), fault, silence]) {
    server.google.replies.revoke = reply;
    await signOut(server, session);
  }
  await Promise.all(server.work);
  await server.send('/auth/unknown?code=4/auth-code');
  await server.send('/auth/start', { method: 'DELETE' });
  for (const env of [...SECRET_NAMES.map(envWithout), fullEnv({ SESSION_KEY: 'short' })]) {
    await server.send('/auth/start', { env });
    await server.send(callbackPath({ code: '4/auth-code', state: 'x' }), { env });
    await refresh(server, session, { env });
    await signOut(server, session, { env });
  }
  await server.send('/auth/start?hint=hint@example.com');
  const signOutRequest = new Request(`${ORIGIN}/auth/sign-out`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: `${SESSION}=${session}` },
  });
  await server.handler(signOutRequest, fullEnv(), () => {
    throw new Error('boom for leak@example.com at https://exospine.app/?code=leaky');
  });
  const exploding = new Proxy(fullEnv(), {
    get: () => {
      throw new Error(`boom for leak@example.com at https://exospine.app/?code=leaky`);
    },
  });
  await server.send('/auth/start', { env: exploding });
  await refresh(server, session, { env: exploding });
  await signOut(server, session, { env: exploding });
  await server.send(callbackPath({ code: '4/auth-code', state: 'x' }), { env: exploding });
  return [...seen, 'wrong-state-value', 'hint@example.com'];
}

describe('logs', () => {
  it.each<[string, unknown[]]>([
    ['a private value', ['token ya29.abc']],
    ['a private value inside an object', [{ user: { email: EMAIL } }]],
    ['an Error object', ['failed', new Error('x')]],
    ['an Error inside an object', [{ cause: new TypeError('x') }]],
    ['an address', ['GET https://exospine.app/auth/callback']],
  ])('the detector catches %s', (_name, line) => {
    expect(leaksIn([line], PRIVATE)).not.toEqual([]);
  });

  it('the detector sees what is written to any console method', () => {
    const lines = captureConsole();
    console.debug(CLIENT_SECRET);
    console.table([{ EMAIL }]);
    expect(leaksIn(lines, PRIVATE)).toEqual(expect.arrayContaining([CLIENT_SECRET, EMAIL]));
  });

  it('hold nothing private on any path', async () => {
    const lines = captureConsole();
    const seen = await walkEveryPath();
    expect(lines.length).toBeGreaterThan(0);
    expect(leaksIn(lines, [...PRIVATE, ...seen])).toEqual([]);
  }, 90_000);
});
