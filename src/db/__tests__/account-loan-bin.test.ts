// @vitest-environment node
import { type AccountId, type EntryId, usageTotal, utcMillis } from '@/domain';
import { afterEach, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getAccountUsage } from '../repositories/account-stats-repository';
import { purgeAccountBinStatements } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteLoanStatements,
  listUnusedLoanEntries,
} from '../repositories/loan-delete-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const bank = 'bank' as AccountId;

it('a binned Loan keeps its Account in use, and "Delete them for good" leaves the Loan item alone', async () => {
  client = await createMemoryClient();
  await migrate(client);
  const loan = testLoan({ accountId: bank, startMode: 'account' });
  const principal = testEntry({
    id: 'p' as EntryId,
    accountId: bank,
    loanId: loan.id,
    kind: 'loan-principal',
    categoryId: null,
  });
  await client.transaction([
    accountStatement(testAccount({ id: bank, name: 'Bank', sortOrder: 0 })),
    loanStatement(loan),
    createEntryStatement(principal),
  ]);
  const rows = await listUnusedLoanEntries(client, loan.id);
  await client.transaction(deleteLoanStatements(loan, rows, utcMillis(9000), 'g1'));
  const items = await listAllBinItems(client);

  expect(items.map((item) => [item.itemType, item.accountIds])).toEqual([['loan', [bank]]]);
  expect(purgeAccountBinStatements(bank, items, utcMillis(10_000))).toEqual([]);
  expect(await listAllBinItems(client)).toHaveLength(1);
  expect(await getAccountUsage(client, bank)).toEqual({
    entries: 0,
    budgets: 0,
    loans: 0,
    deletedEntries: 0,
    deletedItems: 1,
  });
  expect(usageTotal(await getAccountUsage(client, bank))).toBeGreaterThan(0);
});
