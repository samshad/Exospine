// @vitest-environment node
import { type AccountId, type CurrencyCode } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { firstRunSeed } from '../testing/seeds';

let client: DbClient | undefined;
afterEach(async () => {
  await client?.close();
  client = undefined;
});

describe('accountStatement', () => {
  it('stores the Account exactly as given, closed and at its sort order', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction(firstRunSeed('CAD' as CurrencyCode));

    const old = testAccount({
      id: 'old' as AccountId,
      name: 'Old card',
      sortOrder: 6,
      isClosed: true,
    });
    await client.transaction([accountStatement(old)]);

    const rows = await listAccounts(client);
    const saved = rows.find((row) => row.id === 'old');
    expect(saved).toMatchObject({
      name: 'Old card',
      sortOrder: 6,
      isClosed: true,
      currency: 'CAD',
    });
  });
});

describe('testTransfer', () => {
  it('builds both halves of one group, out of `from` and into `to`', () => {
    const [out, into] = testTransfer('g', 'chq' as AccountId, 'sav' as AccountId);
    expect(out).toMatchObject({
      id: 'g-out',
      kind: 'transfer',
      direction: 'outflow',
      accountId: 'chq',
      transferGroup: 'g',
      categoryId: null,
    });
    expect(into).toMatchObject({
      id: 'g-in',
      kind: 'transfer',
      direction: 'inflow',
      accountId: 'sav',
      transferGroup: 'g',
      categoryId: null,
    });
  });
});
