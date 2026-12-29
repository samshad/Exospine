/**
 * The Worker of the browser test: the real login server with a fake Google beside it. It has its
 * own config (`wrangler.jsonc` here) and is never deployed.
 */
import { createLoginHandler } from '../../servers/login/handler';
import { CLIENT_ID, CLIENT_SECRET, FAKE_PATH, fakeGoogle } from './fake-google';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

/** A made-up key of 32 bytes: it opens nothing. */
const SESSION_KEY = btoa('e2e-made-up-session-key-32-bytes');

export default {
  async fetch(
    request: Request,
    env: Env,
    context: { waitUntil: (work: Promise<unknown>) => void },
  ) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(FAKE_PATH)) return fakeGoogle(request);
    if (!url.pathname.startsWith('/auth/')) return env.ASSETS.fetch(request);
    // Google is another site, and the app's service worker must not answer for it. A name under
    // `localhost` is both, and never leaves this machine.
    const google = `http://google.localhost:${url.port}${FAKE_PATH}`;
    const handle = createLoginHandler({
      fetch: (input, init) => fakeGoogle(new Request(input, init)),
      now: Date.now,
      google: {
        authorize: `${google}authorize`,
        token: `${google}token`,
        userInfo: `${google}userinfo`,
        revoke: `${google}revoke`,
      },
    });
    const secrets = {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      SESSION_KEY,
    };
    return handle(request, secrets, (work) => {
      context.waitUntil(work);
    });
  },
};
