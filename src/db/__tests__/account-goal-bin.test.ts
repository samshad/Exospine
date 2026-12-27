// @vitest-environment node
import { type AccountId, buildDeleteBundle, type EntryId, usageTotal, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getAccountUsage } from '../repositories/account-stats-repository';
import { purgeAccountBinStatements } from '../repositories/accounts-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const aid = 'acct' as AccountId;

describe('Account delete with a binned Goal', () => {
  it('keeps the Account in use and "Delete them for good" leaves the Goal item alone', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const goal = testGoal();
    const scheduled = testEntry({
      id: 'sch' as EntryId,
      accountId: aid,
      goalId: goal.id,
      status: 'scheduled',
    });
    await client.transaction([
      accountStatement(testAccount({ id: aid, name: 'Acct', sortOrder: 0 })),
      goalStatement(goal),
    ]);
    const bundle = buildDeleteBundle(
      [{ type: 'goal', goal, entries: [scheduled] }],
      utcMillis(9000),
      'g1',
    );
    await client.transaction(deleteBundleStatements(bundle));

    expect(await getAccountUsage(client, aid)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 0,
      deletedEntries: 0,
      deletedItems: 1,
    });
    expect(usageTotal(await getAccountUsage(client, aid))).toBeGreaterThan(0);

    const items = await listAllBinItems(client);
    expect(purgeAccountBinStatements(aid, items, utcMillis(10_000))).toEqual([]);
    expect(await listAllBinItems(client)).toHaveLength(1);
    expect(usageTotal(await getAccountUsage(client, aid))).toBeGreaterThan(0);
  });
});
