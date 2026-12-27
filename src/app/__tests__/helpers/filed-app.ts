import type { Statement, StartupResult } from '@/db';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { memoryStart, renderApp } from './render-app';

type Database = Extract<StartupResult, { kind: 'ready' }>['database'];

/** Opens the app at `path` over `seed`, the whole of it: `openFiled('/', taxSeed(taxFiling('q3')))`. */
export function openFiled(path: string, seed: readonly Statement[]) {
  let database: Database | undefined;
  let failing: string | null = null;
  const base = memoryStart(seed);
  const view = renderApp({
    path,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') {
        database = result.database;
        const query = database.client.query.bind(database.client);
        database.client.query = (sql, params) =>
          failing !== null && sql.includes(`FROM ${failing}`)
            ? Promise.reject(new Error('unreadable'))
            : query(sql, params);
      }
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** Reads any rows: `rows<{ kind: string }>('SELECT kind FROM entries')`. */
  const rows: Database['client']['query'] = async (sql, params) => {
    if (database === undefined) throw new Error('the database is not ready');
    return database.client.query(sql, params);
  };
  /** Makes every later read of `table` fail. */
  const fail = (table: string) => {
    failing = table;
  };
  return { ...view, user, rows, fail };
}
