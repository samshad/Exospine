import {
  type CivilDate,
  type Entry,
  type StartTax,
  editedArchivedCount,
  type Loan,
  type LoanEditLists,
  type LoanEditRead,
  type LoanId,
  type LoanSums,
  nextStamp,
  type MinorUnits,
  sumsOfFirstRow,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { listAccounts } from './accounts-repository';
import { listBooks } from './books-repository';
import { insertEntryWhenStatement } from './entries-repository';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { gated } from './guarded-delete-statements';
import type { LoanActionEnv } from './loan-action-core';
import { countedCategoryChanged, interestCategoryChanged } from './loan-category-statements';
import { type LoanAsRead, notDeleted, readUnchanged } from './loan-guards';
import { LOAN_EDIT_COLUMNS, loanEditParams } from './loan-row';
import { type LoanRows, readLoanRows } from './loan-rows-read';
import { installmentEntry } from './loan-statements';
import type { LoanWithAmounts } from './loan-totals-sql';
import { loanEditRows } from './loan-writes-repository';
import { getLoan } from './loans-repository';
import { type SqlFragment, updateRowStatement, wherePart } from './sql-fragment';

/** All that the write of a Loan edit rests on, read at one time. */
export interface LoanEditBasis {
  /** For `checkLoanEdit` and `answerLoanEdit`; its sums are `sumsOfFirstRow`. */
  readonly read: LoanEditRead & { readonly sums: LoanWithAmounts };
  /** The Loan's own Principal, as stored. */
  readonly storedPrincipal: MinorUnits;
  readonly lists: LoanEditLists;
  readonly rows: LoanRows;
  readonly asRead: LoanAsRead;
  /** Every Principal row, for the filed-return question. */
  readonly principals: readonly Entry[];
}

/** `readLoanRows` with the start row's tax, and every Principal row. */
export async function readTaxedLoanRows(
  client: ReadClient,
  loanId: LoanId,
): Promise<{ rows: LoanRows; principals: readonly Entry[] }> {
  const [found, stored] = await Promise.all([
    readLoanRows(client, loanId),
    client.query<EntryRow>(
      `SELECT ${ENTRY_SELECT} FROM entries WHERE loan_id = ? AND kind = 'loan-principal'`,
      [loanId],
    ),
  ]);
  const principals = stored.flatMap((row) => rowToEntry(row) ?? []);
  const start = principals.find((row) => row.id === found.first?.id);
  const rows: LoanRows =
    found.first === null || start === undefined
      ? found
      : { ...found, first: { ...found.first, tax: start, accountId: start.accountId } };
  return { rows, principals };
}

/**
 * Reads a Loan for the first plan of an edit and for every later check of it; null when it is gone.
 * The guard is read first: a change saved during the other reads then holds the write back.
 */
export async function readLoanEdit(
  client: ReadClient,
  loanId: LoanId,
): Promise<LoanEditBasis | null> {
  const asRead = await readUnchanged(client, loanId);
  if (asRead === null) return null;
  const [sums, { rows, principals }, accounts, books] = await Promise.all([
    getLoan(client, loanId),
    readTaxedLoanRows(client, loanId),
    listAccounts(client),
    listBooks(client),
  ]);
  if (sums === null) return null;
  const { createdAt, updatedAt } = asRead;
  return {
    read: {
      sums: sumsOfFirstRow(sums, rows.first),
      startRow: rows.first,
      moreOn: rows.moreOn,
      waiting: rows.waiting,
      createdAt,
      updatedAt,
    },
    lists: { accounts, books },
    rows,
    asRead,
    principals,
    storedPrincipal: sums.loan.principal,
  };
}

/** Whether an edit of this group replaced Installments: its Delete Markers prove that it landed. */
export async function loanEditMarked(client: ReadClient, groupId: string): Promise<boolean> {
  const prefix = `loan-plan:${groupId}:entries:`;
  const rows = await client.query<{ n: number }>(
    'SELECT EXISTS (SELECT 1 FROM delete_markers WHERE id >= ? AND id < ?) AS n',
    [prefix, `${prefix}\u{10FFFF}`],
  );
  return rows[0]?.n === 1;
}

/**
 * The columns an edit writes, with their values. The remembered count is never the form's: it is
 * written only when the edit of an archived Loan changes it. The Principal is not written when the
 * form showed another amount, the first row's, and it was left so.
 */
function ownColumns(sums: LoanSums, loan: Loan, storedPrincipal: MinorUnits) {
  const archivedInstallmentCount = editedArchivedCount(sums, loan);
  const shown = sums.loan.principal;
  const kept = new Set([
    ...(archivedInstallmentCount === sums.loan.archivedInstallmentCount
      ? ['archived_installment_count']
      : []),
    ...(shown !== storedPrincipal && loan.principal === shown ? ['principal'] : []),
  ]);
  const values = loanEditParams({ ...loan, archivedInstallmentCount });
  return LOAN_EDIT_COLUMNS.map((column, i) => ({ column, value: values[i] ?? null })).filter(
    ({ column }) => !kept.has(column),
  );
}

/** The Entry a statement touches carries the stamp `expected` makes of the one it was read with. */
const entryAsRead = (stamps: string, expected: SqlFragment): SqlFragment => ({
  sql: `EXISTS (SELECT 1 FROM json_each(?) k
      WHERE k.key = entries.id AND ${expected.sql} = entries.updated_at)`,
  params: [stamps, ...expected.params],
});

/**
 * One batch for a Loan edit, all of it or nothing. `loan` is what `checkLoanEdit` or
 * `answerLoanEdit` gave for `basis.read`, not the form's. The Loan is written only while it and all
 * its Entries are as read. The rest runs only when this write landed: the Loan has the stamp this
 * write gives AND its values, because on a Device with a slow clock another write can give the same
 * stamp. Each Entry also needs its own stamp, so the batch sent again changes nothing.
 */
export function loanEditStatements(
  { read, rows, asRead, lists, storedPrincipal }: LoanEditBasis,
  {
    loan,
    startOn,
    tax,
  }: { readonly loan: Loan; readonly startOn: CivilDate; readonly tax?: StartTax },
  { groupId, nextId, now }: Pick<LoanActionEnv, 'groupId' | 'nextId' | 'now'>,
): Statement[] {
  const own = ownColumns(read.sums, loan, storedPrincipal);
  const columns = own.map(({ column }) => column);
  const values = own.map(({ value }) => value);
  const landed: SqlFragment = {
    sql: `EXISTS (SELECT 1 FROM loans WHERE id = ? AND ? = updated_at
        AND ${columns.map((column) => `${column} IS ?`).join(' AND ')})`,
    params: [loan.id, nextStamp(now, read.updatedAt), ...values],
  };
  const { changed, created, categories, follow } = loanEditRows(
    {
      current: read.sums,
      loan,
      startOn,
      rows,
      books: lists.books,
      accounts: lists.accounts,
      ...(tax && { tax }),
    },
    groupId,
    now,
  );
  const untouched = wherePart(landed, entryAsRead(asRead.stamps, { sql: 'k.value', params: [] }));
  // A Category statement may have stamped a waiting Installment just before: the counted one a row
  // without interest, the interest one a row with it.
  const stampAfter = (ran: boolean): SqlFragment =>
    ran ? { sql: 'MAX(?, k.value + 1)', params: [now] } : { sql: 'k.value', params: [] };
  const counted = stampAfter(countedCategoryChanged(read.sums.loan, loan));
  const interest = stampAfter(interestCategoryChanged(read.sums.loan, loan));
  const beforeFollow = wherePart(
    landed,
    entryAsRead(asRead.stamps, {
      sql: `CASE WHEN entries.loan_interest_amount IS NULL THEN ${counted.sql} ELSE ${interest.sql} END`,
      params: [...counted.params, ...interest.params],
    }),
  );
  return [
    gated(updateRowStatement('loans', columns, values, loan.id, now), asRead.unchanged),
    ...changed.map((statement) => gated(statement, untouched)),
    ...created.map((installment) => {
      const entry = installmentEntry(loan, nextId(), installment, now);
      return insertEntryWhenStatement(entry, wherePart(landed, notDeleted(entry)));
    }),
    ...categories.map((statement) => gated(statement, untouched)),
    ...(follow === null ? [] : [gated(follow, beforeFollow)]),
  ];
}
