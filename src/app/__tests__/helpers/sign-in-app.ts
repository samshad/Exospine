import { createMemoryStorage } from '@/db/testing';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

import { memoryStart, ONBOARDED, renderApp } from './render-app';

/** The browser storage keys, as the build plan names them. */
export const NOTE_KEY = 'exospine.signedIn';
export const SIGN_OUT_MARK = 'exospine.signOutPending';
export const STARTED_KEY = 'exospine.signInStarted';

export const PERSON = 'person@example.com';

/** Storage of a Device that signed in before, with nothing else in it. */
export function signedInStorage(email: string = PERSON) {
  return createMemoryStorage({
    [NOTE_KEY]: JSON.stringify({ email, accountId: 'account-1' }),
  });
}

/**
 * One Device: its browser storage and login server stay the same over every `open`, so a second
 * `open` after `unmount` is a reload. Set the server's answers on `login` before opening.
 */
export function device(storage = createMemoryStorage()) {
  const login = createFakeLoginPort();
  const start = memoryStart(ONBOARDED, storage, undefined, login);
  return { login, storage, open: (path: string) => renderApp({ path, start }) };
}
