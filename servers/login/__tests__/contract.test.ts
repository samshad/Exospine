/** One pass through all four routes with a cookie jar. Only Google is faked. */
import { expect, it } from 'vitest';
import { EMAIL, SUBJECT } from './helpers/fake-google';
import {
  callbackPath,
  cookiesOf,
  createServer,
  LOGIN,
  locationOf,
  ORIGIN,
  SESSION,
} from './helpers/server';

it('signs a person in, refreshes and signs them out', async () => {
  const server = createServer();
  const jar = new Map<string, string>();
  async function visit(path: string, method = 'GET') {
    const origin = method === 'GET' ? null : ORIGIN;
    const response = await server.send(path, { method, cookies: Object.fromEntries(jar), origin });
    for (const [name, cookie] of Object.entries(cookiesOf(response))) {
      if (cookie.attributes['max-age'] === '0') jar.delete(name);
      else jar.set(name, cookie.value);
    }
    return response;
  }

  const atGoogle = locationOf(await visit('/auth/start'));
  expect([...jar.keys()]).toEqual([LOGIN]);

  const state = atGoogle.searchParams.get('state') ?? '';
  const back = await visit(callbackPath({ state, code: '4/auth-code' }));
  expect(locationOf(back).href).toBe(`${ORIGIN}/overview?sign-in=ok`);
  expect([...jar.keys()]).toEqual([SESSION]);

  const refreshed = await visit('/auth/refresh', 'POST');
  expect(refreshed.status).toBe(200);
  expect(await refreshed.json()).toEqual({
    accessToken: 'ya29.access-token-value',
    expiresIn: 1234,
    email: EMAIL,
    accountId: SUBJECT,
  });
  expect([...jar.keys()]).toEqual([SESSION]);

  expect((await visit('/auth/sign-out', 'POST')).status).toBe(204);
  expect(jar.size).toBe(0);
  await Promise.all(server.work);
  expect(server.google.calls.map((call) => call.endpoint)).toEqual(['token', 'token', 'revoke']);

  expect((await visit('/auth/refresh', 'POST')).status).toBe(401);
});
