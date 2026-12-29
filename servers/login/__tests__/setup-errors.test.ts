import { describe, expect, it } from 'vitest';
import type { LoginEnv } from '../handler';
import { CLIENT_ID, CLIENT_SECRET } from './helpers/fake-google';
import { captureConsole, textOf } from './helpers/logs';
import {
  createServer,
  envWithout,
  fullEnv,
  refresh,
  SECRET_NAMES,
  SESSION_KEY,
  signIn,
  signOut,
  type Server,
} from './helpers/server';

const ROUTES: [string, (server: Server, session: string, env: LoginEnv) => Promise<Response>][] = [
  ['start', (server, _session, env) => server.send('/auth/start', { env })],
  ['refresh', (server, session, env) => refresh(server, session, { env })],
  ['sign-out', (server, session, env) => signOut(server, session, { env })],
];

/** Calls a route with a broken setting, holding a cookie made while the setting was right. */
async function broken(route: (typeof ROUTES)[number][1], env: LoginEnv) {
  const server = createServer();
  const { session } = await signIn(server);
  server.google.calls.length = 0;
  const lines = captureConsole();
  const response = await route(server, session, env);
  return { server, response, lines, log: textOf(lines) };
}

async function expectSetupError(
  result: Awaited<ReturnType<typeof broken>>,
  name: string,
  values: string[],
) {
  expect(result.response.status).toBe(500);
  const body = await result.response.text();
  expect(result.log).toContain(name);
  for (const value of values) {
    expect(result.log).not.toContain(value);
    expect(body).not.toContain(value);
  }
  expect(body).not.toContain(name);
  expect(result.server.google.calls).toEqual([]);
}

describe.each(ROUTES)('%s with a broken setup', (_route, send) => {
  const values = [CLIENT_ID, CLIENT_SECRET, SESSION_KEY];

  it.each(SECRET_NAMES)('answers 500 and logs only the name when %s is missing', async (name) => {
    const result = await broken(send, envWithout(name));
    await expectSetupError(result, name, values);
    // One line that holds the name and nothing else.
    expect(result.lines).toEqual([[name]]);
  });

  it.each([
    ['16 bytes', Buffer.alloc(16, 1).toString('base64')],
    ['31 bytes', Buffer.alloc(31, 1).toString('base64')],
    ['33 bytes', Buffer.alloc(33, 1).toString('base64')],
    ['not base64', '!!! this is not base64 at all, just text !!!'],
  ])('treats a SESSION_KEY of %s as a setup error', async (_name, key) => {
    const result = await broken(send, fullEnv({ SESSION_KEY: key }));
    await expectSetupError(result, 'SESSION_KEY', [...values, key]);
  });
});

describe('secrets with spaces and line ends around them', () => {
  const padded = {
    GOOGLE_CLIENT_ID: `  ${CLIENT_ID}\r\n`,
    GOOGLE_CLIENT_SECRET: `\n${CLIENT_SECRET} `,
    SESSION_KEY: ` ${SESSION_KEY}\n`,
  };

  it('are trimmed before use', async () => {
    const server = createServer();
    const { target, session } = await signIn(server, { env: padded });
    expect(target.searchParams.get('client_id')).toBe(CLIENT_ID);
    const [call] = server.google.callsTo('token');
    expect(call?.form.get('client_id')).toBe(CLIENT_ID);
    expect(call?.form.get('client_secret')).toBe(CLIENT_SECRET);
    // The same key without the padding opens the cookie, and the ID token's client still matches.
    const response = await refresh(server, session);
    expect(response.status).toBe(200);
    expect(server.google.callsTo('userInfo')).toEqual([]);
  });
});
