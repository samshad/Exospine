import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';

import type { Database } from '../startup/start-database';
import { DatabaseContext } from './database-context';

interface DatabaseProviderProps {
  database: Database;
  children: ReactNode;
}

export function DatabaseProvider({ database, children }: DatabaseProviderProps) {
  const queryClient = useQueryClient();

  // Saves that failed and then succeeded on retry changed data after the screen last read it.
  useEffect(() => {
    const { tracker } = database;
    let wasFailing = tracker.getState().failedSinceIdle;
    return tracker.subscribe(() => {
      const { failedSinceIdle } = tracker.getState();
      if (wasFailing && !failedSinceIdle) void queryClient.invalidateQueries();
      wasFailing = failedSinceIdle;
    });
  }, [database, queryClient]);

  // Once per database: a second call does nothing.
  useEffect(() => {
    database.sync.connect(queryClient);
  }, [database, queryClient]);

  return <DatabaseContext value={database}>{children}</DatabaseContext>;
}
