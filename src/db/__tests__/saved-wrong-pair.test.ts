/** A Transfer that is already saved wrong can still be changed and deleted; it cannot grow (#700). */
import { type AccountId, type Entry, type EntryId, type MinorUnits } from '@/domain';
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransferHalf } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const half = (id: string, direction: Entry['direction'], value: number) =>
  testTransferHalf({
    id: id as EntryId,
    direction,
    accountId: (direction === 'outflow' ? 'a' : 'b') as AccountId,
    amount: value as MinorUnits,
  });

async function saved(...halves: Entry[]) {
  const storage = await createMemoryClient();
  await openBinDatabase(() => Promise.resolve(storage));
  await storage.transaction(
    [
      ...['a', 'b'].map((id) => accountStatement(testAccount({ id: id as AccountId, name: id }))),
      ...halves.map(createEntryStatement),
    ],
    { unchecked: true },
  );
  const run = (sql: string) => storage.transaction([{ sql }]);
  return { storage, run };
}

const WRONG = [half('out', 'outflow', 1200), half('in', 'inflow', 999)] as const;

it.each([
  ['one half is corrected', "UPDATE entries SET amount = 1100 WHERE id = 'in'"],
  ['a title changes', "UPDATE entries SET title = 'Rent'"],
  ['one half is deleted', "DELETE FROM entries WHERE id = 'in'"],
  ['both halves are deleted', 'DELETE FROM entries'],
])('writes when %s', async (_name, sql) => {
  const { run } = await saved(...WRONG);
  await expect(run(sql)).resolves.not.toThrow();
});

it('lets a group of three shrink to a wrong two', async () => {
  const { run } = await saved(...WRONG, half('third', 'outflow', 1200));
  await expect(run("DELETE FROM entries WHERE id = 'third'")).resolves.not.toThrow();
});

it('refuses a wrong half that joins a lone one', async () => {
  const { storage } = await saved(WRONG[0]);
  await expect(storage.transaction([createEntryStatement(WRONG[1])])).rejects.toThrow(
    'no longer match',
  );
});
