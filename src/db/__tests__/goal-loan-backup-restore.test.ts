// @vitest-environment node
import { seedSaved } from '@/test/seed-saved';
import { type EntryId, type GoalId, type LoanId, utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import { deleteLoanStatements } from '../repositories/loan-delete-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';

it('a Backup with a Goal and a Loan restores them whole, with their Entries and bin items', async () => {
  const db = await openBinDatabase();
  const goal = testGoal({ id: 'goal-live' as GoalId, name: 'Holiday' });
  const binGoal = testGoal({ id: 'goal-bin' as GoalId, name: 'Bike', sortOrder: 1 });
  const loan = testLoan({ id: 'loan-live' as LoanId, name: 'Car' });
  const binLoan = testLoan({ id: 'loan-bin' as LoanId, name: 'Phone', sortOrder: 1 });
  const contribution = testEntry({ id: 'e-goal' as EntryId, goalId: goal.id, categoryId: null });
  const principal = loanRow('e-principal', loan.id, 'loan-principal', 100000);
  const binPrincipal = loanRow('e-bin-principal', binLoan.id, 'loan-principal', 100000);
  const scheduled = testEntry({
    id: 'e-bin-goal' as EntryId,
    goalId: binGoal.id,
    status: 'scheduled',
    categoryId: null,
  });
  await seedSaved(
    db.tracker.write(saveKeys.backupRestore, [
      goalStatement(goal),
      goalStatement(binGoal),
      loanStatement(loan),
      loanStatement(binLoan),
      createEntryStatement(contribution),
      createEntryStatement(principal),
      createEntryStatement(binPrincipal),
      createEntryStatement(scheduled),
    ]),
  );
  await seedSaved(
    db.tracker.write(saveKeys.backupRestore, [
      ...deleteGoalStatements(binGoal, [scheduled], utcMillis(9000), 'g-goal'),
      ...deleteLoanStatements(binLoan, [binPrincipal], utcMillis(9000), 'g-loan'),
    ]),
  );

  const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  expect(snapshot.data.goals.map((row) => row.id)).toEqual(['goal-live']);
  expect(snapshot.data.loans.map((row) => row.id)).toEqual(['loan-live']);
  const binBefore = await listAllBinItems(db.client);
  expect(binBefore.map((item) => item.itemType).sort()).toEqual(['goal', 'loan']);

  await seedSaved(
    db.tracker.write(saveKeys.backupRestore, [
      { sql: 'DELETE FROM recently_deleted' },
      { sql: 'DELETE FROM delete_markers' },
      { sql: 'DELETE FROM entries' },
      { sql: 'DELETE FROM goals' },
      { sql: 'DELETE FROM loans' },
      goalStatement(testGoal({ id: 'stale' as GoalId, name: 'Stale' })),
    ]),
  );
  const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });
  expect(result.ok).toBe(true);

  expect(await db.client.query('SELECT id, name FROM goals')).toEqual([
    { id: 'goal-live', name: 'Holiday' },
  ]);
  expect(await db.client.query('SELECT id, name FROM loans')).toEqual([
    { id: 'loan-live', name: 'Car' },
  ]);
  expect(
    await db.client.query(
      'SELECT id FROM entries WHERE goal_id IS NOT NULL OR loan_id IS NOT NULL ORDER BY id',
    ),
  ).toEqual([{ id: 'e-goal' }, { id: 'e-principal' }]);
  expect(await listAllBinItems(db.client)).toEqual(binBefore);
  const again = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  expect(again.checksum).toBe(snapshot.checksum);
});
