/** The Cloudflare Worker entry: `/auth/` goes to the login server, the rest stays plain files. */
import { createLoginHandler, type LoginEnv } from './handler';

interface Env extends LoginEnv {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

interface ExecutionContext {
  waitUntil: (work: Promise<unknown>) => void;
}

const login = createLoginHandler({
  // Wrapped: the Worker's `fetch` refuses to be called as a method of another object.
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  // Fixed here and never read from the environment, so no setting can send a login elsewhere.
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    userInfo: 'https://openidconnect.googleapis.com/v1/userinfo',
    revoke: 'https://oauth2.googleapis.com/revoke',
  },
});

export default {
  fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
    // Cloudflare can also call the Worker for an address that matches no file.
    if (!new URL(request.url).pathname.startsWith('/auth/')) return env.ASSETS.fetch(request);
    return login(request, env, (work) => {
      context.waitUntil(work);
    });
  },
};
