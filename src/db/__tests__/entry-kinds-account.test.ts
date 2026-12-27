// @vitest-environment node
import {
  type AccountId,
  closePlanItems,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  planAccountClose,
  planBulk,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { closeAccountStatements } from '../repositories/account-close-statements';
import { deleteAccountStatements } from '../repositories/account-delete-repository';
import { bulkFieldStatements } from '../repositories/bulk-statements';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { EVERY_KIND, OTHER_ACCOUNT, realOfKind } from './entry-kinds-table';
import { openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(5000);
const HELD = 'acc-held' as AccountId;
const held = testAccount({ id: HELD, name: 'Held' });
const other = testAccount({ id: OTHER_ACCOUNT, name: 'Other' });

/** A ledger with the two Accounts and `entry`. */
async function withAccounts(entry: Entry): Promise<DbClient> {
  const opened = await openLedger([entry]);
  await opened.transaction([accountStatement(held), accountStatement(other)]);
  return opened;
}

const accountOfEntry = async (): Promise<(string | null)[]> =>
  (await client.query<{ account_id: string | null }>('SELECT account_id FROM entries')).map(
    (row) => row.account_id,
  );

const heldAccounts = async (): Promise<number> =>
  (await client.query('SELECT id FROM accounts WHERE id = ?', [HELD])).length;

describe('every kind of Entry and its Account (#706)', () => {
  it.each(EVERY_KIND)('%s: an Account in use is not deleted', async (kind) => {
    client = await withAccounts(realOfKind(kind, { accountId: HELD }));
    await client.transaction(deleteAccountStatements(held, DEFAULT_ACCOUNT_ID, NOW, 'group-1'));
    expect(await heldAccounts()).toBe(1);
  });

  it.each(EVERY_KIND)('%s: a merge takes it along', async (kind) => {
    client = await withAccounts(realOfKind(kind, { accountId: HELD }));
    await client.transaction(await mergeAccountStatements(client, held, other, NOW));
    expect(await accountOfEntry()).toEqual([OTHER_ACCOUNT]);
    expect(await heldAccounts()).toBe(0);
  });

  it.each(EVERY_KIND)('%s: a close leaves a Posted one where it is', async (kind) => {
    const entry = realOfKind(kind, { accountId: HELD });
    client = await withAccounts(entry);
    const plan = planAccountClose(closePlanItems(held, [entry], [held, other]), HELD);
    await client.transaction(
      closeAccountStatements(held, DEFAULT_ACCOUNT_ID, plan, NOW, 'group-1'),
    );
    expect(await accountOfEntry()).toEqual([HELD]);
  });

  it.each(EVERY_KIND)('%s: a bulk Account change writes what it says', async (kind, decided) => {
    const entry = realOfKind(kind, { accountId: HELD });
    client = await withAccounts(entry);
    const { eligible } = planBulk('account', [entry], {
      accounts: [held, other],
      categories: [],
      pickedKind: null,
    });
    const { statements } = bulkFieldStatements(eligible, { account_id: OTHER_ACCOUNT }, NOW);
    await client.transaction(statements);
    expect(await accountOfEntry()).toEqual([decided.bulk.account === null ? OTHER_ACCOUNT : HELD]);
  });
});
