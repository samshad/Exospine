/** A Loan keeps its interest Category and the amount paid each time wherever it goes (#794). */
// @vitest-environment node
import {
  type CategoryId,
  type CivilDate,
  type EntryId,
  type Loan,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  deleteLoanStatements,
  listUnusedLoanEntries,
} from '../repositories/loan-delete-repository';
import { LOAN_SELECT, type LoanRow, rowToLoan } from '../repositories/loan-row';
import { readLoanRows } from '../repositories/loan-rows-read';
import { installmentStatements } from '../repositories/loan-statements';
import { createLoanStatements, saveLoanStatements } from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';

let opened: Database[] = [];
afterEach(() => {
  for (const database of opened) database.tracker.stop();
  opened = [];
});

const loan = testLoan({
  interestCategoryId: 'cat-interest' as CategoryId,
  installmentPaymentAmount: 25000 as MinorUnits,
});
const START = '2026-12-01' as CivilDate;

/** A database that holds `stored`, created as the Loan form creates it. */
async function created(stored: Loan): Promise<Database> {
  const database = await openBinDatabase();
  opened.push(database);
  let next = 0;
  const nextId = () => `row-${String((next += 1))}` as EntryId;
  await writeBin(database, createLoanStatements(stored, START, nextId, utcMillis(1000)));
  return database;
}

const read = async (database: Database, id: LoanId = loan.id) =>
  (await getLoan(database.client, id))?.loan;

const storedInterest = (database: Database) =>
  database.client.query(
    `SELECT l.interest_category_id, l.installment_payment_amount, e.loan_interest_amount
     FROM loans l JOIN entries e ON e.loan_id = l.id`,
  );

describe('the interest Category and the amount paid each time of a Loan', () => {
  it('are read back after a create and after a save', async () => {
    const database = await created(loan);
    expect(await read(database)).toEqual(loan);

    const current = await getLoan(database.client, loan.id);
    if (current === null) throw new Error('no Loan');
    const next: Loan = {
      ...loan,
      interestCategoryId: 'cat-other' as CategoryId,
      installmentPaymentAmount: 30000 as MinorUnits,
    };
    const input = {
      current,
      loan: next,
      startOn: START,
      rows: { first: null, moreOn: null, waiting: [] },
    };
    await writeBin(
      database,
      saveLoanStatements(input, 'edit', () => 'none' as EntryId, utcMillis(2000)),
    );
    expect(await read(database)).toEqual(next);
  });

  it.each([
    [4667, 4667],
    [null, null],
    [0, null],
    [-5, null],
  ])('are read with a waiting Installment stored with %s of interest', async (stored, read) => {
    const database = await created(loan);
    const waiting = { dueOn: START, amount: 88000 as MinorUnits, interest: null };
    const nextId = () => 'wait-1' as EntryId;
    await writeBin(database, installmentStatements(loan, [waiting], nextId, utcMillis(2000)));
    await writeBin(database, [
      {
        sql: "UPDATE entries SET loan_interest_amount = ? WHERE status = 'scheduled'",
        params: [stored],
      },
    ]);
    const rows = await readLoanRows(database.client, loan.id);
    expect(rows.waiting.map((row) => [row.amount, row.interest])).toEqual([[88000, read]]);
  });

  it('are in a Backup, with the interest of a payment, and come back from it', async () => {
    const database = await created(loan);
    await writeBin(database, [{ sql: 'UPDATE entries SET loan_interest_amount = 4667' }]);
    const snapshot = await buildBackupSnapshot(database.client, { exportedAt: 1_700_000_000_000 });

    await database.tracker.write(saveKeys.backupRestore, [
      { sql: 'DELETE FROM entries' },
      { sql: 'DELETE FROM loans' },
    ]);
    const result = await restoreBackupSnapshot(database, { rawText: JSON.stringify(snapshot) });

    expect(result.ok).toBe(true);
    expect(await storedInterest(database)).toEqual([
      {
        interest_category_id: 'cat-interest',
        installment_payment_amount: 25000,
        loan_interest_amount: 4667,
      },
    ]);
  });

  /** The Loan deleted and restored; `changes` rewrite the stored text of the item first. */
  async function restored(stored: Loan, changes: readonly [string, string][] = []) {
    const database = await created(stored);
    const entries = await listUnusedLoanEntries(database.client, stored.id);
    expect(entries).toHaveLength(1);
    await writeBin(database, deleteLoanStatements(stored, entries, utcMillis(5000), 'g'));
    for (const change of changes) {
      await writeBin(database, [
        { sql: 'UPDATE recently_deleted SET rows_json = REPLACE(rows_json, ?, ?)', params: change },
      ]);
    }
    const [item] = await listAllBinItems(database.client);
    const plan = await planRestoreItem(database.client, item?.id ?? '', utcMillis(9000));
    await writeBin(database, plan.statements);
    return read(database, stored.id);
  }

  it('are empty on a Loan from an item made before the columns', async () => {
    const back = await restored(testLoan({ planKind: 'flexible' }), [
      [',"interest_category_id":null', ''],
      [',"installment_payment_amount":null', ''],
    ]);
    expect(back).toMatchObject({ interestCategoryId: null, installmentPaymentAmount: null });
  });

  it('are kept on a Loan from an item made with them', async () => {
    expect(await restored(loan)).toEqual(loan);
  });

  it.each([
    ['interest_category_id', ''],
    ['installment_payment_amount', 1.5],
  ])('make the Loan unreadable when %s cannot be read', async (column, value) => {
    const database = await created(loan);
    const [row] = await database.client.query<LoanRow>(`SELECT ${LOAN_SELECT} FROM loans`);
    if (row === undefined) throw new Error('no row');
    expect(rowToLoan(row)).not.toBeNull();
    expect(rowToLoan({ ...row, [column]: value })).toBeNull();
  });
});
