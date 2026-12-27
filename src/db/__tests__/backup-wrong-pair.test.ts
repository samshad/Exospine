/** A Backup that holds a Transfer that is not right is restored whole: nobody loses a Backup by it (#700). */
import type { AccountId, EntryId, MinorUnits } from '@/domain';
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransferHalf } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const half = (id: string, side: 'out' | 'in', amount: number) =>
  testTransferHalf({
    id: id as EntryId,
    accountId: (side === 'out' ? 'a' : 'b') as AccountId,
    direction: side === 'out' ? 'outflow' : 'inflow',
    amount: amount as MinorUnits,
  });

const OUT = half('out', 'out', 1200);
const WRONG = half('wrong', 'in', 999);

it.each([
  ['an empty ledger', []],
  ['a ledger that has one of its halves', [OUT]],
])('restores a wrong pair and a third half over %s', async (_name, left) => {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await storage.transaction(
    [
      ...['a', 'b'].map((id) => accountStatement(testAccount({ id: id as AccountId, name: id }))),
      ...[OUT, WRONG, half('third', 'in', 1200)].map(createEntryStatement),
    ],
    { unchecked: true },
  );
  const saved = () =>
    storage.query('SELECT id, amount, account_id, transfer_group FROM entries ORDER BY id');
  const before = await saved();
  const rawText = JSON.stringify(await buildBackupSnapshot(database.client));
  await storage.transaction([{ sql: 'DELETE FROM entries' }, ...left.map(createEntryStatement)], {
    unchecked: true,
  });

  const result = await restoreBackupSnapshot(database, { rawText });
  expect(result.ok).toBe(true);
  expect(before).toHaveLength(3);
  expect(await saved()).toEqual(before);
});
