/** Outside `/auth/`, the site with the login server answers as before (#859). */
import { type APIRequestContext, expect } from '@playwright/test';

import { APP, test } from './sign-in-helpers';

const PLAIN = 'http://localhost:4173';
const NAVIGATION = { accept: 'text/html', 'sec-fetch-mode': 'navigate' };

async function answerOf(request: APIRequestContext, url: string, headers: Record<string, string>) {
  const response = await request.get(url, { headers, maxRedirects: 0 });
  const sent = response.headers();
  delete sent.date;
  return { status: response.status(), headers: sent, body: await response.text() };
}

for (const path of ['/accounts', '/no-such-file.js']) {
  test(`${path} answers the same with the fake as with the app alone`, async ({ request }) => {
    for (const headers of [NAVIGATION, {}]) {
      const plain = await answerOf(request, PLAIN + path, headers);
      expect(await answerOf(request, APP + path, headers)).toEqual(plain);
      // `single-page-application`: what matches no file gets the app's page.
      expect(plain.status).toBe(200);
      expect(plain.headers['content-type']).toMatch(/^text\/html/);
      expect(plain.body).toBe((await answerOf(request, `${PLAIN}/`, headers)).body);
    }
  });
}

test('an unknown /auth/ address is not found', async ({ request }) => {
  for (const origin of [PLAIN, APP]) {
    expect((await request.get(`${origin}/auth/no-such-page`)).status()).toBe(404);
  }
});
