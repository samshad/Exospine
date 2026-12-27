import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { DatabaseContext } from '../hooks/database-context';
import { newQueryClient } from '../hooks/query-client';
import type { Database } from '../startup/start-database';

/** The `renderHook` wrapper of a db hook test: the database and the app's query client (pass your own to spy on or read its cache). */
export const wrapperFor = (database: Database, queryClient = newQueryClient()) => {
  return ({ children }: { children: ReactNode }) => (
    <DatabaseContext.Provider value={database}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DatabaseContext.Provider>
  );
};
