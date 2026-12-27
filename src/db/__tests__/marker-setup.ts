import type { AccountId } from '@/domain';

import type { DbClient } from '../client/db-client';
import type { Database } from '../startup/start-database';
import { binAccount, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { accountStatement } from '../testing/account-fixture';
import { createMemoryClient } from '../testing/memory-client';

export const BANK = 'bank' as AccountId;
export const OTHER = 'other' as AccountId;

/** A database whose storage can refuse one save, or all, for a moment. */
export async function openShaky() {
  const held: DbClient = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(held));
  const works = held.transaction.bind(held);
  await writeBin(database, [
    accountStatement(binAccount(BANK)),
    accountStatement(binAccount(OTHER)),
  ]);
  return {
    database,
    /** Refuses the next `times` saves; those after it work. */
    refuse: (times: number) => {
      let left = times;
      held.transaction = (...sent) => {
        if (left === 0) return works(...sent);
        left -= 1;
        return Promise.reject(new Error('disk full'));
      };
    },
    /** The next save lands, but its answer does not come back. */
    loseAnswer: () => {
      held.transaction = async (...sent) => {
        held.transaction = works;
        await works(...sent);
        throw new Error('answer lost');
      };
    },
  };
}

/** A person's next press is never in the same millisecond: the stamps differ. */
export const aMoment = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Live Entries that Sync would remove on every Device: a marker at or after their own change (02 §5.3.5). */
export const doomed = ({ client }: Pick<Database, 'client'>) =>
  client.query<{ id: string }>(
    `SELECT DISTINCT e.id FROM entries e JOIN delete_markers m
      ON m.table_name = 'entries' AND m.row_id = e.id AND m.deleted_at >= e.updated_at
      ORDER BY e.id`,
  );
