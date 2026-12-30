import { type Entry, planResolution, utcMillis } from '@/domain';

import type { DbClient, Statement } from '../client/db-client';
import { markerRows, openBinDatabase } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { day } from './schedule-fixtures';

export const TODAY = day('2026-12-10');
export const NOW = utcMillis(50_000);

/** A press of Pay; `amount` is what the person typed, `null` leaves the bill's own. */
export const planPay = (rows: readonly Entry[], amount: Entry['amount'] | null = null) =>
  planResolution(rows, {
    action: 'pay',
    paidOn: TODAY,
    amount,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: NOW,
  });

/**
 * A database on storage a test can break. `refuse` refuses that many writes. `held` collects
 * writes until the test lets them go. `budget` cuts the power after that many statements: the
 * transaction that passes it runs only so far and fails, and so does every later one.
 * `sent` counts the statements asked for; `direct` writes past all of it, as another writer does.
 */
export async function openDisk() {
  const disk = {
    refuse: 0,
    held: null as (() => void)[] | null,
    budget: null as number | null,
    sent: 0,
  };
  let real: DbClient | null = null;
  const database = await openBinDatabase(async (): Promise<DbClient> => {
    const client = await createMemoryClient();
    real = client;
    return {
      ...client,
      transaction: async (statements: readonly Statement[], options) => {
        if (disk.refuse > 0) {
          disk.refuse -= 1;
          throw new Error('disk busy');
        }
        const { held, budget } = disk;
        if (held !== null) await new Promise<void>((go) => held.push(go));
        disk.sent += statements.length;
        if (budget !== null && statements.length > budget) {
          disk.budget = 0;
          const stop = { sql: 'SELECT * FROM power_cut', params: [] };
          await client
            .transaction([...statements.slice(0, budget), stop], options)
            .catch(() => undefined);
          throw new Error('disk busy');
        }
        if (budget !== null) disk.budget = budget - statements.length;
        await client.transaction(statements, options);
      },
    };
  });
  const direct = async (...statements: Statement[]) => {
    if (real === null) throw new Error('missing client');
    await real.transaction(statements, { unchecked: true });
  };
  return { database, disk, direct };
}

/** Every stored Entry and every Entry Delete Marker: the whole money outcome. */
export async function outcome({ database }: Awaited<ReturnType<typeof openDisk>>) {
  const entries = await database.client.query<Record<string, string | number | null>>(
    `SELECT id, status, amount, direction, due_on, occurred_on, transfer_group AS grp
     FROM entries ORDER BY id`,
  );
  return {
    rows: entries.map((row) => Object.values(row).join(' ')),
    markers: (await markerRows(database, 'entries')).map((m) => [m.row_id, m.deleted_at]),
  };
}
