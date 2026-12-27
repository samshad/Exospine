import { type AccountId } from '@/domain';
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

const HERE = testAccount({ id: 'acc-here' as AccountId, name: 'Here' });
const GONE = 'acc-gone' as AccountId;

it('restores a Backup whole that holds a wrong Transfer and a Loan on a gone Account', async () => {
  const storage = await createMemoryClient();
  const old = await openBinDatabase(() => Promise.resolve(storage));
  await storage.transaction(
    [
      accountStatement(HERE),
      // Both halves on one Account, and a Loan whose Account has a Delete Marker.
      ...testTransfer('wrong', HERE.id, HERE.id).map(createEntryStatement),
      loanStatement(testLoan({ accountId: GONE })),
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('m-gone', 'accounts', ?, 5, 5, 5)`,
        params: [GONE],
      },
    ],
    { unchecked: true },
  );
  const snapshot = await buildBackupSnapshot(old.client, { exportedAt: 1_700_000_000_000 });
  const rawText = JSON.stringify(snapshot);

  const fresh = await openBinDatabase();
  const restored = await restoreBackupSnapshot(fresh, { rawText, byteLength: rawText.length });

  expect(restored).toMatchObject({ ok: true });
  const again = await buildBackupSnapshot(fresh.client, { exportedAt: 1_700_000_000_000 });
  expect(again.data).toEqual(snapshot.data);
  expect(again.data.entries).toHaveLength(2);
  expect(again.data.loans).toMatchObject([{ account_id: GONE }]);
  expect(again.data.delete_markers).toContainEqual(expect.objectContaining({ row_id: GONE }));
});
