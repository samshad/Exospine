import {
  type Entry,
  type Loan,
  type LoanFault,
  loanFault,
  type LoanId,
  type LostLoan,
  lostLoans,
} from '@/domain';
import { paymentDirection } from '@/domain/loans/loan-fit';

import type { ReadClient } from '../client/db-client';
import { type EntryRow, rowToEntry } from './entry-row';
import { ENTRY_SELECT_COLUMNS } from './filtered-entries';
import { rowOfKinds } from './json-guards';
import { LOAN_COLUMN_KINDS, LOAN_SELECT, type LoanRow, rowToLoan } from './loan-row';
import { POSTED } from './sql-fragment';

/** A Loan that is stored wrong, and what is wrong with it. */
export interface FaultyLoan {
  readonly loan: Loan;
  readonly fault: LoanFault;
}

const LOAN_FIELDS = LOAN_SELECT.split(', ');
/** Both tables have an `id` and a `currency`, so each Loan column gets a name of its own. */
const LOAN_FIELD = 'of_loan_';
const LOAN_COLUMNS_SQL = LOAN_FIELDS.map((name) => `l.${name} AS ${LOAN_FIELD}${name}`).join(', ');

const loanOf = (row: EntryRow): Loan | null => {
  const stored = rowOfKinds<LoanRow>(
    LOAN_COLUMN_KINDS,
    Object.fromEntries(LOAN_FIELDS.map((name) => [name, row[`${LOAN_FIELD}${name}`]])),
  );
  return stored === null ? null : rowToLoan(stored);
};

/**
 * The Loans that `loanFault` could name, and more: waiting payments written at two times, or a
 * Posted one in another currency or on the other side. It only saves reading the rows of the rest.
 */
const MAYBE_FAULTY_SQL = `SELECT p.loan_id FROM entries p JOIN loans o ON o.id = p.loan_id
  WHERE p.kind = 'loan-payment'
  GROUP BY p.loan_id
  HAVING COUNT(DISTINCT CASE WHEN p.status = 'scheduled' THEN p.created_at END) > 1
    OR SUM(p.${POSTED} AND (
      p.currency <> o.currency OR p.direction <> CASE o.direction WHEN 'lent' THEN ? ELSE ? END
    )) > 0`;
const MAYBE_FAULTY_PARAMS = [
  paymentDirection({ direction: 'lent' }),
  paymentDirection({ direction: 'borrowed' }),
];

/**
 * The Loans that are stored wrong (`loanFault`), of all Loans or of one. One statement reads each
 * Loan with its Entries, so no save lands between the two. A Loan with a row that cannot be read
 * is left out: its amounts are not to be trusted.
 */
export async function listLoanFaults(
  client: ReadClient,
  loanId: LoanId | null = null,
): Promise<FaultyLoan[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT_COLUMNS}, ${LOAN_COLUMNS_SQL}
     FROM loans l JOIN entries e ON e.loan_id = l.id
     WHERE ${loanId === null ? `l.id IN (${MAYBE_FAULTY_SQL})` : 'l.id = ?'}
     ORDER BY l.is_pinned DESC, l.sort_order, l.name, l.id, e.occurred_on, e.created_at, e.id`,
    loanId === null ? MAYBE_FAULTY_PARAMS : [loanId],
  );
  const read = new Map<string, { loan: Loan | null; entries: (Entry | null)[] }>();
  for (const row of rows) {
    const key = String(row.loan_id);
    const found = read.get(key) ?? { loan: loanOf(row), entries: [] };
    found.entries.push(rowToEntry(row));
    read.set(key, found);
  }
  return [...read.values()].flatMap(({ loan, entries }) => {
    const readable = entries.filter((entry) => entry !== null);
    if (loan === null || readable.length < entries.length) return [];
    const fault = loanFault(loan, readable);
    return fault === null ? [] : [{ loan, fault }];
  });
}

/** The payments that wait for a Loan that is not stored (`lostLoans`), soonest due first. */
export async function listLostLoans(client: ReadClient): Promise<LostLoan[]> {
  const rows = await client.query<EntryRow & { in_bin: number }>(
    `SELECT ${ENTRY_SELECT_COLUMNS}, EXISTS (
       SELECT 1 FROM recently_deleted r WHERE r.item_type = 'loan' AND r.item_id = e.loan_id
     ) AS in_bin
     FROM entries e
     WHERE e.loan_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM loans l WHERE l.id = e.loan_id)
     ORDER BY e.occurred_on, e.created_at, e.id`,
  );
  return lostLoans(
    rows.flatMap((row) => {
      const entry = rowToEntry(row);
      return entry === null ? [] : [{ entry, inBin: row.in_bin === 1 }];
    }),
  );
}
