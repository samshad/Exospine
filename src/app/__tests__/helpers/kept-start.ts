import type { Statement, StartupResult } from '@/db';

import { memoryStart } from './render-app';

type Row = Record<string, string | number | null>;

/** One database for every start, so a second render is a reload of it; `query` reads its rows. */
export function keptStart(seed: readonly Statement[]) {
  const base = memoryStart(seed);
  let result: StartupResult | undefined;
  const start = async () => (result ??= await base());
  const query = (sql: string): Promise<Row[]> => {
    if (result?.kind !== 'ready') throw new Error('not ready');
    return result.database.client.query<Row>(sql);
  };
  return { start, query };
}
