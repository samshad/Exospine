/** `isRightTransfer` and the SQL of the ledger check give one answer for every pair of halves. */
import {
  type AccountId,
  type CurrencyCode,
  type Entry,
  isRightTransfer,
  type MinorUnits,
} from '@/domain';
import { expect, it } from 'vitest';

import { RefusedWriteError } from '../client/refused-write-error';
import { createEntryStatement } from '../repositories/entries-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const X = 'x' as AccountId;
const Y = 'y' as AccountId;

/** Every second half beside every Account of the first: 3 x 3 Accounts, direction, amount, currency. */
function allPairs(): [Entry, Entry][] {
  const [half, pair] = testTransfer('t', X, Y);
  const pairs: [Entry, Entry][] = [];
  for (const from of [X, Y, null])
    for (const to of [X, Y, null])
      for (const direction of [pair.direction, half.direction])
        for (const amount of [pair.amount, (pair.amount + 1) as MinorUnits])
          for (const currency of [pair.currency, 'USD' as CurrencyCode])
            pairs.push([
              { ...half, accountId: from },
              { ...pair, accountId: to, direction, amount, currency },
            ]);
  return pairs;
}

it('agrees on all 72 pairs, without an Account too', async () => {
  const client = await createMemoryClient();
  await migrate(client);
  await client.transaction([X, Y].map((id) => accountStatement(testAccount({ id, name: id }))));
  const pairs = allPairs();
  const wrong: unknown[] = [];
  let saved = 0;
  for (const [half, pair] of pairs) {
    const isSaved = await client.transaction([half, pair].map(createEntryStatement)).then(
      () => true,
      (error: unknown) => {
        if (error instanceof RefusedWriteError) return false;
        throw error;
      },
    );
    if (isSaved !== isRightTransfer(half, pair)) wrong.push([half, pair]);
    if (isSaved) saved += 1;
    await client.transaction([{ sql: 'DELETE FROM entries' }]);
  }
  expect(pairs).toHaveLength(72);
  expect(wrong).toEqual([]);
  expect(saved).toBe(2);
  await client.close();
});
