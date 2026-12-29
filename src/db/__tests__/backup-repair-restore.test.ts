// @vitest-environment node
import { seedSaved } from '@/test/seed-saved';
import {
  type BackupData,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { RESTORE_FAILED_TEXT } from '@/shared/lib/restore-clear-texts';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import { listLostLoans } from '../repositories/loan-faults-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planPurgeExpired } from '../repositories/recently-deleted-restore';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { DAY, markerRows, openBinDatabase } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry, testTransferHalf } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { sealed } from './snapshot-backup-restore-setup';

const category = (id: string, parentId: string | null): Statement => ({
  sql: `INSERT INTO categories (id, name, kind, parent_id, created_at, updated_at)
    VALUES (?, ?, 'expense', ?, 7, 7)`,
  params: [id, id, parentId],
});

const limit = (budgetId: string, categoryId: string): Statement => ({
  sql: `INSERT INTO budget_category_limits
      (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES (?, ?, 5000, NULL, 7)`,
  params: [budgetId, categoryId],
});

const title = (id: string, categoryId: string, subcategoryId: string | null): Statement => ({
  sql: `INSERT INTO saved_titles
      (id, pattern, match_mode, category_id, subcategory_id, created_at, updated_at)
    VALUES (?, ?, 'contains', ?, ?, 7, 7)`,
  params: [id, id, categoryId, subcategoryId],
});

const entry = (id: string, over: Partial<Entry> = {}): Statement =>
  createEntryStatement(testEntry({ id: id as EntryId, ...over }));

/** A waiting Installment of 250.00, paid from Cash, with a Category. */
const waiting = (id: string, due: string): Statement =>
  createEntryStatement(
    loanRow(id, 'gone-loan' as LoanId, 'loan-payment', 25000, {
      categoryId: 'cat-groceries' as CategoryId,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      occurredOn: due as CivilDate,
      dueOn: due as CivilDate,
    }),
  );

/** A started database holding the first-run seed and `rows`, stored without the save checks. */
async function deviceWith(rows: readonly Statement[]): Promise<Database> {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await storage.transaction([...rows], { unchecked: true });
  return database;
}

const stored = async (database: Database): Promise<BackupData> =>
  (await buildBackupSnapshot(database.client, { exportedAt: 1_700_000_000_000 })).data;

/** A sealed Backup file of a device holding `rows`, with the rows it holds. */
async function backupOf(rows: readonly Statement[]) {
  const database = await deviceWith(rows);
  const data = await stored(database);
  return { data, rawText: await sealed(database, data) };
}

const restore = (database: Database, rawText: string) =>
  restoreBackupSnapshot(database, { rawText });

async function restoreFresh(rawText: string) {
  const database = await openBinDatabase();
  const result = await restore(database, rawText);
  if (!result.ok) throw new Error(result.error.message);
  return { database, count: result.value.repairedCount, data: await stored(database) };
}

/** The rows with the named fields of the named rows changed; every row named must be there. */
function changed<Row extends { readonly id: string }>(
  rows: readonly Row[],
  changes: Record<string, Partial<Row>>,
): Row[] {
  const ids = rows.map((row) => row.id);
  expect(ids).toEqual(expect.arrayContaining(Object.keys(changes)));
  return rows.map((row) => ({ ...row, ...changes[row.id] }));
}

/** Eight broken links: one each for R1, R3, R4, R5, R6, R7, R9 and R10, and rows to leave alone. */
const BROKEN: readonly Statement[] = [
  category('c-orphan', 'gone-parent'),
  budgetStatement(testBudget()),
  limit('budget-1', 'cat-groceries'),
  limit('gone-budget', 'cat-groceries'),
  title('t-gone', 'gone-category', null),
  title('t-sub', 'cat-groceries', 'gone-sub'),
  title('t-fine', 'cat-groceries', null),
  entry('e-category', { categoryId: 'gone-category' as CategoryId }),
  entry('e-sub', { subcategoryId: 'gone-sub' as CategoryId }),
  entry('e-goal', { goalId: 'gone-goal' }),
  createEntryStatement(
    loanRow('e-payment', 'gone-loan' as LoanId, 'loan-payment', 88000, {
      categoryId: 'cat-groceries' as CategoryId,
    }),
  ),
  { sql: `UPDATE entries SET loan_interest_amount = 4667 WHERE id = 'e-payment'` },
  createEntryStatement(loanRow('e-principal', 'gone-loan' as LoanId, 'loan-principal', 100000)),
];

/** What `BROKEN` must be stored as after a Restore. */
function repaired(data: BackupData): BackupData {
  expect(data.saved_titles.map((row) => row.id).sort()).toEqual(['t-fine', 't-gone', 't-sub']);
  expect(data.budget_category_limits).toHaveLength(2);
  return {
    ...data,
    categories: changed(data.categories, { 'c-orphan': { parent_id: null } }),
    budget_category_limits: data.budget_category_limits.filter(
      (row) => row.budget_id === 'budget-1',
    ),
    saved_titles: changed(data.saved_titles, { 't-sub': { subcategory_id: null } }).filter(
      (row) => row.id !== 't-gone',
    ),
    entries: changed(data.entries, {
      'e-category': { category_id: null },
      'e-sub': { subcategory_id: null },
      'e-goal': { goal_id: null },
      'e-payment': { loan_id: null, loan_interest_amount: null, kind: 'standard' },
    }),
  };
}

describe('a Restore of a Backup with broken links', () => {
  it('stores every repaired row, leaves the rest as it was, and counts the repairs', async () => {
    const file = await backupOf(BROKEN);

    const after = await restoreFresh(file.rawText);

    expect(after.count).toBe(8);
    expect(after.data).toEqual(repaired(file.data));
  });

  it('keeps a grocery Entry of a missing Category in the Account balance', async () => {
    const source = await deviceWith([
      entry('e-grocery', {
        categoryId: 'gone-category' as CategoryId,
        amount: 5000 as MinorUnits,
      }),
    ]);
    const balance = (database: Database) =>
      getAccountBalanceOn(database.client, DEFAULT_ACCOUNT_ID, '2026-12-12' as CivilDate);
    expect(await balance(source)).toBe(-5000);
    const data = await stored(source);

    const after = await restoreFresh(await sealed(source, data));

    expect(after.count).toBe(1);
    expect(after.data.entries).toEqual(
      changed(data.entries, { 'e-grocery': { category_id: null } }),
    );
    expect(after.data.entries).toMatchObject([{ amount: 5000, category_id: null }]);
    expect(await balance(after.database)).toBe(-5000);
  });

  it('finds nothing to repair in a Backup made after it', async () => {
    const first = await restoreFresh((await backupOf(BROKEN)).rawText);

    const again = await restoreFresh(await sealed(first.database, first.data));

    expect(again.count).toBe(0);
    expect(again.data).toEqual(first.data);
  });

  it('refuses a missing Account and keeps the old data whole', async () => {
    const file = await backupOf([
      entry('e-bad', { accountId: 'gone-account' as Entry['accountId'] }),
    ]);
    const device = await deviceWith([entry('mine')]);
    const old = await stored(device);

    const result = await restore(device, file.rawText);

    expect(result).toMatchObject({ ok: false, error: { code: 'broken-reference' } });
    expect(await stored(device)).toEqual(old);
  });

  it('keeps the old data when storage refuses, and repairs once when tried again', async () => {
    const file = await backupOf(BROKEN);
    const device = await deviceWith([entry('mine')]);
    const old = await stored(device);
    await seedSaved(
      device.tracker.write(saveKeys.preference('trigger'), [
        {
          sql: "CREATE TRIGGER no_settings BEFORE INSERT ON synced_settings BEGIN SELECT RAISE(ABORT, 'disk full'); END",
        },
      ]),
    );

    expect(await restore(device, file.rawText)).toEqual({
      ok: false,
      error: { code: 'storage', message: RESTORE_FAILED_TEXT },
    });
    expect(await stored(device)).toEqual(old);

    await seedSaved(
      device.tracker.write(saveKeys.preference('trigger'), [{ sql: 'DROP TRIGGER no_settings' }]),
    );
    expect(await restore(device, file.rawText)).toMatchObject({
      ok: true,
      value: { repairedCount: 8 },
    });
    expect(await stored(device)).toEqual(repaired(file.data));
  });
});

describe('a Restore of rows that are not broken links', () => {
  it('counts nothing for a healthy file and stores it as it is', async () => {
    const file = await backupOf([
      category('c-sub', 'cat-groceries'),
      budgetStatement(testBudget()),
      limit('budget-1', 'cat-groceries'),
      title('t-fine', 'cat-groceries', 'c-sub'),
      goalStatement(testGoal()),
      loanStatement(testLoan()),
      entry('e-goal', { subcategoryId: 'c-sub' as CategoryId, goalId: 'goal-1' }),
      createEntryStatement(loanRow('e-principal', 'loan-1' as LoanId, 'loan-principal', 100000)),
    ]);

    const after = await restoreFresh(file.rawText);

    expect(after.count).toBe(0);
    expect(after.data).toEqual(file.data);
  });

  it('restores a lone Transfer half as it is', async () => {
    const file = await backupOf([
      createEntryStatement(
        testTransferHalf({ id: 'half' as EntryId, amount: 20000 as MinorUnits }),
      ),
    ]);

    const after = await restoreFresh(file.rawText);

    expect(after.count).toBe(0);
    expect(after.data).toEqual(file.data);
  });

  it('leaves the waiting Installments of a missing Loan for the lost-Loan notice', async () => {
    const file = await backupOf([waiting('w-1', '2027-01-10'), waiting('w-2', '2027-02-10')]);

    const after = await restoreFresh(file.rawText);

    expect(after.count).toBe(0);
    expect(after.data).toEqual(file.data);
    const lost = await listLostLoans(after.database.client);
    expect(lost.map((loan) => [loan.loanId, loan.inBin, loan.rows.length])).toEqual([
      ['gone-loan', false, 2],
    ]);
  });

  it('counts nothing for the link to a Goal that expired from Recently Deleted', async () => {
    const goal = testGoal();
    const device = await deviceWith([goalStatement(goal), entry('e-goal', { goalId: goal.id })]);
    await seedSaved(
      device.tracker.write(
        saveKeys.backupRestore,
        deleteGoalStatements(goal, [], utcMillis(5000), 'g-goal'),
      ),
    );
    const { statements, purged } = await planPurgeExpired(device.client, utcMillis(100 * DAY));
    expect(purged).toBe(1);
    await seedSaved(device.tracker.write(saveKeys.backupRestore, statements));
    expect(await listAllBinItems(device.client)).toEqual([]);
    expect(await markerRows(device, 'goals')).toMatchObject([{ row_id: goal.id }]);
    const data = await stored(device);
    expect(data.goals).toEqual([]);
    expect(data.entries).toMatchObject([{ goal_id: goal.id }]);

    const after = await restoreFresh(await sealed(device, data));

    expect(after.count).toBe(0);
    expect(after.data).toEqual({
      ...data,
      entries: changed(data.entries, { 'e-goal': { goal_id: null } }),
    });
  });
});
