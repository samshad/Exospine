// @vitest-environment node
import { type BudgetId, utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';

it('a Backup with a limit whose Category is gone still restores it as it is (#738)', async () => {
  const db = await openBinDatabase();
  // Stored by a version that wrote a limit without looking at its Category.
  await db.tracker.write(saveKeys.backupRestore, [
    budgetStatement(testBudget({ id: 'b-1' as BudgetId })),
    {
      sql: `INSERT INTO budget_category_limits
        (budget_id, category_id, limit_amount, limit_share, updated_at) VALUES (?, ?, ?, NULL, ?)`,
      params: ['b-1', 'gone', 5000, utcMillis(1)],
    },
  ]);
  const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  await db.tracker.write(saveKeys.backupRestore, [{ sql: 'DELETE FROM budget_category_limits' }]);

  const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });

  expect(result.ok).toBe(true);
  expect(
    await db.client.query('SELECT category_id, limit_amount FROM budget_category_limits'),
  ).toEqual([{ category_id: 'gone', limit_amount: 5000 }]);
});
