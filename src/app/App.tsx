import {
  browserKeyValueStore,
  browserStartupDeps,
  startDatabase,
  type StartupResult,
  watchDeviceCleared,
} from '@/db';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { AppProviders } from './providers/AppProviders';
import { BootGate } from './providers/BootGate';
import { RootErrorBoundary } from './providers/RootErrorBoundary';
import { routes } from './router/routes';
import { NO_UPDATES, UpdatePortContext, type UpdatePort } from './update/update-port';

const router = createBrowserRouter(routes);

/** Dev builds only: `/?seed=demo` fills an empty database with demo data. Production builds drop this branch. */
async function startInBrowser(): Promise<StartupResult> {
  // Before the start, so a parked or failed tab learns of a clear too.
  watchDeviceCleared(browserKeyValueStore(), () => {
    window.location.reload();
  });
  const result = await startDatabase(browserStartupDeps());
  if (import.meta.env.DEV && result.kind === 'ready' && location.search.includes('seed=demo')) {
    // A dynamic import, so the demo data never loads outside this dev-only branch.
    const { seedDemoData } = await import('@/db/dev/demo-seed');
    await seedDemoData(result.database.client, result.database.tracker);
  }
  return result;
}

interface AppProps {
  /** Tests pass a memory-backed start; the app uses the browser worker. */
  start?: () => Promise<StartupResult>;
  /** The service-worker update port; the default never has an update. */
  updates?: UpdatePort;
}

export function App({ start = startInBrowser, updates = NO_UPDATES }: AppProps) {
  return (
    <AppProviders>
      <RootErrorBoundary>
        <UpdatePortContext value={updates}>
          <BootGate start={start}>
            <RouterProvider router={router} />
          </BootGate>
        </UpdatePortContext>
      </RootErrorBoundary>
    </AppProviders>
  );
}
