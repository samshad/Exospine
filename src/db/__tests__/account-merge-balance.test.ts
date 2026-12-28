// @vitest-environment node
import { type AccountId, type Entry, type EntryId, utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import { accountMergeBatch } from './account-merge-batch';
import { listAccountSummaries } from '../repositories/account-stats-repository';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { createTransferStatements } from '../repositories/transfer-statements';
import { saveKeys } from '../save/save-keys';
import { testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';

const aid = (id: string) => id as AccountId;
const row = (id: string, account: string, amount: number, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    accountId: aid(account),
    amount: amount as Entry['amount'],
    direction: 'outflow',
    ...over,
  });
const half = (
  id: string,
  group: string,
  account: string,
  amount: number,
  direction: Entry['direction'],
) =>
  row(id, account, amount, {
    kind: 'transfer',
    categoryId: null,
    direction,
    transferGroup: group,
  });

it('merging A into B drops their Transfer and keeps the rest, B = old A + old B (plan 5.2 D4)', async () => {
  const database = await openBinDatabase();
  const [a, b, c] = ['a', 'b', 'c'].map((id) => testAccount({ id: aid(id), name: id }));
  if (a === undefined || b === undefined || c === undefined) throw new Error('fixture');
  for (const account of [a, b, c]) {
    await database.tracker.write(
      saveKeys.account(account.id),
      createAccountStatements(account, null, utcMillis(1000)),
    );
  }
  await database.tracker.write(saveKeys.bulk('seed'), [
    createEntryStatement(row('a-in', 'a', 100000, { direction: 'inflow' })),
    createEntryStatement(row('b-in', 'b', 40000, { direction: 'inflow' })),
    createEntryStatement(row('b-out', 'b', 10000)),
    ...createTransferStatements([
      half('ab-out', 'ab', 'a', 3000, 'outflow'),
      half('ab-in', 'ab', 'b', 3000, 'inflow'),
    ]),
    ...createTransferStatements([
      half('ac-out', 'ac', 'a', 2000, 'outflow'),
      half('ac-in', 'ac', 'c', 2000, 'inflow'),
    ]),
    createEntryStatement(half('lone', 'gone', 'a', 500, 'inflow')),
  ]);
  const balances = async () => {
    const all = await listAccountSummaries(database.client);
    return [a, b, c].map((account) => all.get(account.id)?.balance);
  };
  // A: 100000 - 3000 - 2000 + 500. B: 40000 - 10000 + 3000. C: 2000.
  expect(await balances()).toEqual([95500, 33000, 2000]);

  await database.tracker.write(
    saveKeys.accountMerge(a.id),
    await accountMergeBatch(database.client, a, b, utcMillis(4000)),
  );

  expect(await balances()).toEqual([undefined, 128500, 2000]);
  const stored = async (id: string) => {
    const entry = await getEntry(database.client, id as EntryId);
    return entry === null ? null : [entry.accountId, entry.amount, entry.direction];
  };
  expect(await stored('ab-out')).toBeNull();
  expect(await stored('ab-in')).toBeNull();
  expect(await stored('ac-out')).toEqual(['b', 2000, 'outflow']);
  expect(await stored('ac-in')).toEqual(['c', 2000, 'inflow']);
  expect(await stored('lone')).toEqual(['b', 500, 'inflow']);
});
