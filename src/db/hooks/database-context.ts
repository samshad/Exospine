import { createContext, useContext } from 'react';

import type { Database } from '../startup/start-database';

export const DatabaseContext = createContext<Database | null>(null);

/** What features see: reads through `client`, writes only through `tracker`. */
export function useDatabase(): Database {
  const database = useContext(DatabaseContext);
  if (!database) throw new Error('useDatabase must be used inside a DatabaseProvider.');
  return database;
}
