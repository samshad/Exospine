import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

export const BIZ = 'biz' as Entry['bookId'];

/** A fresh migrated Ledger holding `entries`. */
export async function openLedger(entries: readonly Entry[]): Promise<DbClient> {
  const client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    {
      sql: `INSERT INTO categories (id, name, kind, parent_id, created_at, updated_at) VALUES ('cat-groceries', 'Groceries', 'expense', NULL, 0, 0)`,
      params: [],
    },
    ...entrySeed(entries),
  ]);
  return client;
}

/** A posted Standard expense `id` on `date`; override any field. */
export function made(id: string, date: string, over: Partial<Entry> = {}): Entry {
  return testEntry({ id: id as EntryId, occurredOn: date as CivilDate, ...over });
}

/** The two halves of a Transfer in `group`, both on `date`: out of "Cash", into `acc-in` (not stored). */
export function transferHalves(group: string, date: string, over: Partial<Entry> = {}): Entry[] {
  const half = (suffix: string, direction: Entry['direction'], accountId: AccountId) =>
    made(`${group}-${suffix}`, date, {
      kind: 'transfer',
      categoryId: null,
      direction,
      accountId,
      transferGroup: group,
      ...over,
    });
  return [half('out', 'outflow', DEFAULT_ACCOUNT_ID), half('in', 'inflow', 'acc-in' as AccountId)];
}
