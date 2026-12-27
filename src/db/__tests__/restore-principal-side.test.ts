// @vitest-environment node
import {
  type CategoryId,
  categoryCurrencies,
  EMPTY_FILTER,
  filteredTotals,
  type LoanId,
} from '@/domain';
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { scopeOnlyContext } from '../repositories/entry-filter-sql';
import { filteredCategoryMonthGroups, filteredTotalGroups } from '../repositories/filtered-totals';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase } from '../testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';

// The app makes no such row, but Restore takes it from an edited Backup file (#693, line 11).
it('counts a restored loan Principal with a Category in no total and no Category report', async () => {
  const db = await openBinDatabase();
  const loan = testLoan({ id: 'loan-live' as LoanId, name: 'Car' });
  const principal = {
    ...loanRow('e-principal', loan.id, 'loan-principal', 100000),
    categoryId: 'cat-other-expense' as CategoryId,
  };
  await db.tracker.write(saveKeys.backupRestore, [
    loanStatement(loan),
    createEntryStatement(principal),
  ]);
  const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  await db.tracker.write(saveKeys.backupRestore, [{ sql: 'DELETE FROM entries' }]);

  const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });

  expect(result.ok).toBe(true);
  expect(await db.client.query('SELECT kind, category_id, amount, loan_id FROM entries')).toEqual([
    { kind: 'loan-principal', category_id: 'cat-other-expense', amount: 100000, loan_id: loan.id },
  ]);
  const ctx = scopeOnlyContext({ kind: 'all' });
  const totals = await filteredTotalGroups(db.client, EMPTY_FILTER, ctx);
  const months = await filteredCategoryMonthGroups(db.client, EMPTY_FILTER, ctx);
  expect([totals.map((g) => g.categoryKind), months.length]).toEqual([['expense'], 1]);
  expect(filteredTotals(totals)).toEqual([]);
  expect(categoryCurrencies(months, 'expense')).toEqual([]);
});
