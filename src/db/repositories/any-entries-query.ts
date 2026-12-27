import type { ReadClient } from '../client/db-client';

/** True when the Ledger holds any live Entry, in any Book and at any date. */
export async function hasAnyEntries(client: ReadClient): Promise<boolean> {
  const rows = await client.query<{ found: number }>(
    'SELECT EXISTS(SELECT 1 FROM entries) AS found',
  );
  return rows[0]?.found === 1;
}
