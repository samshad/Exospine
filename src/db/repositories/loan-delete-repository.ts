import {
  binItemId,
  buildDeleteBundle,
  canDeleteLoan,
  type Entry,
  ENTRY_KINDS,
  ENTRY_STATUSES,
  type Loan,
  type LoanId,
  oneOf,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { guardedBundleStatements } from './guarded-delete-statements';
import { noOtherRow } from './loan-guards';
import { getLoan } from './loans-repository';
import { type SqlFragment, wherePart } from './sql-fragment';
import { countUsage, unusedSql, type UsageCount } from './usage-repository';

/** What a Loan delete found: gone, refused with the usage to show, or allowed with the Loan read. */
export type LoanDeleteCheck =
  | { readonly kind: 'gone' }
  | { readonly kind: 'refused'; readonly usage: UsageCount }
  | { readonly kind: 'allowed'; readonly loan: Loan };

interface FactsRow extends Record<string, string | number | null> {
  kind: string;
  status: string;
}

/**
 * Reads whether a Loan may be deleted (story 93, ADR 0017, plan §10 item 13). Unused means only
 * the first Principal row and waiting Installments: any payment, forgiveness, lend or borrow
 * more row, or any Recently Deleted item other than its own Entries naming the Loan, refuses it
 * (`canDeleteLoan`).
 */
export async function checkLoanDelete(
  client: ReadClient,
  loanId: LoanId,
): Promise<LoanDeleteCheck> {
  const found = await getLoan(client, loanId);
  if (found === null) return { kind: 'gone' };
  const [facts, usage] = await Promise.all([
    client.query<FactsRow>(`SELECT kind, status FROM entries WHERE loan_id = ?`, [loanId]),
    countUsage(client, { loanId }),
  ]);
  // A row that cannot be read counts as a payment: when in doubt, the Loan is used.
  const entries = facts.map((row) => ({
    loanId,
    kind: oneOf(ENTRY_KINDS, row.kind) ?? 'loan-payment',
    status: oneOf(ENTRY_STATUSES, row.status) ?? 'posted',
  }));
  return canDeleteLoan(found.loan, entries, usage.deletedItems)
    ? { kind: 'allowed', loan: found.loan }
    : { kind: 'refused', usage };
}

/**
 * The delete guard in SQL: the Loan is live and no Entry other than its first Principal row and
 * waiting Installments, and no bin item other than the delete's own (`ownItemId`) and the Loan's
 * own binned Entries, names it.
 */
export function loanDeleteGuard(loanId: LoanId, ownItemId: string): SqlFragment {
  const unused = unusedSql({ loanId }, ownItemId);
  return {
    sql: `EXISTS (SELECT 1 FROM loans WHERE id = ?) AND ${unused.sql}`,
    params: [loanId, ...unused.params],
  };
}

/**
 * One batch: the Loan with its first Principal row and waiting Installments move to Recently
 * Deleted as one item, with a Delete Marker each (stamped in SQL). It writes nothing when the Loan
 * is gone, when anything but those rows started naming it since the read (`loanDeleteGuard`), or
 * when a waiting row was added or changed since (`noOtherRow`). `unchanged` holds it back too when
 * the Loan itself was edited (`unchangedSinceNow`, read before the Loan).
 */
export function deleteLoanStatements(
  loan: Loan,
  entries: readonly Entry[],
  now: UtcMillis,
  groupId: string,
  unchanged?: SqlFragment,
): Statement[] {
  const bundle = buildDeleteBundle([{ type: 'loan', loan, entries }], now, groupId);
  const guard = wherePart(
    loanDeleteGuard(loan.id, binItemId(groupId, loan.id)),
    noOtherRow(loan.id, entries),
    ...(unchanged === undefined ? [] : [unchanged]),
  );
  return guardedBundleStatements(bundle, guard, now);
}

/** Every row of an unused Loan: its first Principal row and waiting Installments, oldest id first. */
export async function listUnusedLoanEntries(client: ReadClient, loanId: LoanId): Promise<Entry[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries WHERE loan_id = ? ORDER BY id`,
    [loanId],
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}
