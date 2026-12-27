import type { Entry } from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';

import type { DbClient } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { openBinDatabase } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';

/** An in-memory database that refuses the next `disk.refuse` writes. */
export async function openRefusing() {
  const disk = { refuse: 0 };
  const database = await openBinDatabase(async (): Promise<DbClient> => {
    const real = await createMemoryClient();
    return {
      ...real,
      transaction: async (statements, options) => {
        if (disk.refuse > 0) {
          disk.refuse -= 1;
          throw new Error('disk busy');
        }
        await real.transaction(statements, options);
      },
    };
  });
  /** What each kept write was told in the end, in the order of the presses. */
  const told: (boolean | 'waiting')[] = [];
  /** One write that storage refuses, so that the Save Tracker keeps it. */
  const kept = async (write: () => Promise<unknown>) => {
    await act(async () => {
      const error = await write().then(
        () => null,
        (caught: unknown) => caught,
      );
      if (!isRetryingSave(error)) throw new Error('the write was not kept');
      const at = told.push('waiting') - 1;
      void error.settled.then((saved) => {
        told[at] = saved;
      });
    });
  };
  const recover = async () => {
    disk.refuse = 0;
    await act(async () => {
      await database.tracker.flush();
    });
  };
  const seed = (rows: readonly Entry[]) =>
    database.tracker.write('entry:seed-rows', rows.map(createEntryStatement));
  /** Every stored Entry without its id, sorted, so that two databases can be compared. */
  const stored = async () => {
    const rows = await database.client.query<Record<string, string | number | null>>(
      `SELECT title, status, due_on, occurred_on, amount, direction, account_id, goal_id,
         next_occurrence_created AS made FROM entries`,
    );
    return rows.map((row) => Object.values(row).join(' | ')).sort();
  };
  const unsaved = () => database.tracker.getState().unsavedCount;
  return { database, disk, kept, told, recover, seed, stored, unsaved };
}
