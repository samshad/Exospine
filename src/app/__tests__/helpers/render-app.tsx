import {
  type KeyValueStore,
  type LoginPort,
  saveKeys,
  type Statement,
  startDatabase,
  type StartupResult,
} from '@/db';
import {
  createMemoryClient,
  createMemoryStorage,
  firstRunSeed,
  fixedOwnership,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { CurrencyCode } from '@/domain';
import { preloadLazyPages } from '@/shared/lib/lazy-page';
import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { beforeAll } from 'vitest';

import { AppProviders } from '../../providers/AppProviders';
import { BootGate } from '../../providers/BootGate';
import { RootErrorBoundary } from '../../providers/RootErrorBoundary';
import { routes } from '../../router/routes';
import { NO_UPDATES, UpdatePortContext, type UpdatePort } from '../../update/update-port';

/** Generous, since this runs once per file and may share the machine with other suites. */
const PRELOAD_TIMEOUT_MS = 30_000;

// Every app test file imports this helper, so each file loads every lazy page and dialog before its
// first test. On a busy machine a first load can outlast `findBy`'s one second (#106).
beforeAll(preloadLazyPages, PRELOAD_TIMEOUT_MS);

interface RenderAppOptions {
  path?: string;
  /** Gives the first history entry this key, as a reloaded page keeps its own (a fresh load has none). */
  historyKey?: string;
  /** A page already in history before `path`, as the site you came from before a fresh load (Back returns to it). */
  from?: string;
  /** Statements run once the database is open and migrated, before the app renders. */
  seed?: readonly Statement[];
  /** Replaces the memory-backed start, e.g. to simulate a Storage Failure. */
  start?: () => Promise<StartupResult>;
  /** Replaces the update port, e.g. a fake from `createFakeUpdatePort`. */
  updates?: UpdatePort;
}

/** Seed for a Device that finished Onboarding but has not chosen a Main Currency. */
export const ONBOARDING_DONE: readonly Statement[] = [
  {
    sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
    params: ['onboardingDone', '1'],
  },
];

const CAD = 'CAD' as CurrencyCode;

/** Seed for a Device past every first-run step: CAD, the Cash Account, Starter Categories. */
export const ONBOARDED: readonly Statement[] = [...ONBOARDING_DONE, ...firstRunSeed(CAD)];

/** A real in-memory SQLite database, started the way the browser starts it. */
export function memoryStart(
  seed: readonly Statement[] = [],
  storage: KeyValueStore = createMemoryStorage(),
  openClient: () => ReturnType<typeof createMemoryClient> = createMemoryClient,
  login: LoginPort = createFakeLoginPort(),
): () => Promise<StartupResult> {
  return async () => {
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient,
      requestPersistence: () => Promise.resolve(),
      storage,
      login,
      drive: openFakeDrive,
    });
    if (result.kind === 'ready' && seed.length > 0) {
      const seeded = await result.database.tracker.write(saveKeys.preference('seed'), seed);
      if (!seeded.saved) throw new Error('test seed was not saved');
    }
    return result;
  };
}

function keyedEntry(path: string, key: string) {
  const url = new URL(path, 'http://localhost');
  return { pathname: url.pathname, search: url.search, key };
}

/** Renders the whole app, behind the boot gate, at `path`. Every app test uses this. */
export function renderApp({
  path = '/',
  historyKey,
  from,
  seed,
  start,
  updates = NO_UPDATES,
}: RenderAppOptions = {}) {
  const first = historyKey === undefined ? path : keyedEntry(path, historyKey);
  const router = createMemoryRouter(routes, {
    initialEntries: from === undefined ? [first] : [from, first],
    initialIndex: from === undefined ? 0 : 1,
  });
  const boot = start ?? memoryStart(seed);
  const view = render(
    <AppProviders>
      <RootErrorBoundary>
        <UpdatePortContext value={updates}>
          <BootGate start={boot}>
            <RouterProvider router={router} />
          </BootGate>
        </UpdatePortContext>
      </RootErrorBoundary>
    </AppProviders>,
  );
  return { ...view, router };
}
