import {
  type BookScope,
  type CivilDate,
  type Entry,
  type EntryId,
  financedStarts,
  isInBookScope,
  type Loan,
  type LoanCurrencyTotals,
  type LoanId,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { listBooks } from './books-repository';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import type { SortCursor } from './entry-sort-sql';
import type { FilteredPage } from './filtered-entries';
import { countLinkedEntries, listLinkedEntriesPage } from './linked-entries';
import { LOAN_SELECT, type LoanRow, rowToLoan } from './loan-row';
import { type LoanWithAmounts, totalsOfLoans, withLoanAmounts } from './loan-totals-sql';
import { FINANCED_START_SQL } from './report-narrowing-sql';

/** The financed starts of every Loan (ADR 0056), for the filed-return question of a delete. */
export async function listFinancedStartIds(client: ReadClient): Promise<ReadonlySet<EntryId>> {
  const rows = await client.query<{ id: EntryId }>(
    `SELECT e.id FROM entries e WHERE ${FINANCED_START_SQL}`,
  );
  return new Set(rows.map((row) => row.id));
}

/**
 * The financed starts as they are after a Restore (ADR 0056), from the stored Loans and Principal
 * rows together with those that come back.
 */
export async function listRestoredStartIds(
  client: ReadClient,
  back: { readonly entries: readonly Entry[]; readonly loans: readonly Loan[] },
): Promise<ReadonlySet<EntryId>> {
  const [rows, loans, books] = await Promise.all([
    client.query<EntryRow>(
      `SELECT ${ENTRY_SELECT} FROM entries WHERE kind = 'loan-principal' AND loan_id IS NOT NULL`,
    ),
    readLoans(client, null),
    listBooks(client),
  ]);
  const stored = rows.flatMap((row) => rowToEntry(row) ?? []);
  return financedStarts([...loans, ...back.loans], [...stored, ...back.entries], books);
}

/** Loans in Plan order: the saved order, then name; the pin does not count. */
async function readLoans(client: ReadClient, archived: boolean | null): Promise<Loan[]> {
  const rows = await client.query<LoanRow>(
    `SELECT ${LOAN_SELECT} FROM loans ${archived === null ? '' : 'WHERE is_archived = ?'}
     ORDER BY sort_order, name`,
    archived === null ? [] : [archived ? 1 : 0],
  );
  return rows.flatMap((row) => rowToLoan(row) ?? []);
}

async function readInScope(
  client: ReadClient,
  scope: BookScope,
  archived: boolean | null,
  asOf: CivilDate | null = null,
): Promise<LoanWithAmounts[]> {
  const loans = (await readLoans(client, archived)).filter((loan) =>
    isInBookScope(loan.bookId, scope),
  );
  return withLoanAmounts(client, loans, null, asOf);
}

/** The open Loans in the Book scope, in Plan order, each with its amounts. */
export function listLoans(client: ReadClient, scope: BookScope): Promise<LoanWithAmounts[]> {
  return readInScope(client, scope, false);
}

/** Only the archived Loans in the Book scope, in Plan order. */
export function listArchivedLoans(
  client: ReadClient,
  scope: BookScope,
): Promise<LoanWithAmounts[]> {
  return readInScope(client, scope, true);
}

/** One Loan, open or archived, with its amounts; null when it is gone or unreadable. */
export async function getLoan(client: ReadClient, id: LoanId): Promise<LoanWithAmounts | null> {
  const rows = await client.query<LoanRow>(`SELECT ${LOAN_SELECT} FROM loans WHERE id = ?`, [id]);
  const loan = rows[0] === undefined ? null : rowToLoan(rows[0]);
  return loan === null ? null : ((await withLoanAmounts(client, [loan], id))[0] ?? null);
}

/**
 * Lent and Borrowed per currency over every Loan in the scope, archived unsettled ones included;
 * with `asOf`, what was still owed at the end of that day.
 */
export async function listLoanTotals(
  client: ReadClient,
  scope: BookScope,
  asOf: CivilDate | null = null,
): Promise<LoanCurrencyTotals[]> {
  return totalsOfLoans(await readInScope(client, scope, null, asOf));
}

/** One keyset page of the Entries linked to a Loan (Posted, Scheduled, Skipped), newest first. */
export function listLoanEntriesPage(
  client: ReadClient,
  loanId: LoanId,
  cursor: SortCursor | null,
): Promise<FilteredPage> {
  return listLinkedEntriesPage(client, 'loan_id', loanId, cursor);
}

/** How many Entries the Loan page lists: every Entry linked to it (the count line). */
export function loanEntryCount(client: ReadClient, loanId: LoanId): Promise<number> {
  return countLinkedEntries(client, 'loan_id', loanId);
}
