import { AUTH_PATHS } from '@/shared/lib/login-contract';

/** The longest the app waits for the login server; after that it counts as no connection. */
export const LOGIN_WAIT_MS = 15_000;

/** The browser side of the login server. A fake stands in for it in tests. */
export interface LoginPort {
  /** Rejects when there is no connection. */
  refresh(): Promise<{ status: number; body: unknown }>;
  signOut(): Promise<{ status: number }>;
  isOnline(): boolean;
  /** Returns the way to stop listening. */
  onOnline(listener: () => void): () => void;
  leaveForGoogle(hint?: string): void;
}

/** Default fetch mode on purpose: `same-origin` could turn the `Origin` header into `null`. */
const post = (path: string) =>
  fetch(path, { method: 'POST', signal: AbortSignal.timeout(LOGIN_WAIT_MS) });

export function browserLoginPort(): LoginPort {
  return {
    async refresh() {
      const response = await post(AUTH_PATHS.refresh);
      const body: unknown = await response.json().catch(() => null);
      return { status: response.status, body };
    },
    async signOut() {
      const response = await post(AUTH_PATHS.signOut);
      return { status: response.status };
    },
    isOnline: () => navigator.onLine,
    onOnline(listener) {
      window.addEventListener('online', listener);
      return () => {
        window.removeEventListener('online', listener);
      };
    },
    leaveForGoogle(hint) {
      const query = hint ? `?${new URLSearchParams({ hint }).toString()}` : '';
      window.location.assign(`${AUTH_PATHS.start}${query}`);
    },
  };
}
