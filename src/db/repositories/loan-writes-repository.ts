import {
  type Account,
  type CivilDate,
  type EntryId,
  type Entry,
  NO_TAX_FIELDS,
  type StartTax,
  startRowTax,
  startRowAccount,
  startRowAmount,
  type Book,
  firstDueLocked,
  type Installment,
  type Loan,
  type LoanId,
  loanRowsChanged,
  loanSplitInput,
  planArchive,
  planLoanEdit,
  planRestore,
  splitInstallments,
  type UtcMillis,
  type WaitingInstallment,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { categoryStatements } from './loan-category-statements';
import { LOAN_EDIT_COLUMNS, loanEditParams } from './loan-row';
import type { LoanRows } from './loan-rows-read';
import {
  installmentStatements,
  newLoanRowStatements,
  removeInstallmentStatements,
  updateInstallmentsStatement,
  updatePrincipalStatement,
} from './loan-statements';
import type { LoanWithAmounts } from './loan-totals-sql';
import { reorderStatements } from './reorder-statements';
import { placeholders, updateRowStatement } from './sql-fragment';

/** The paid payments of a Loan, the rows a new counted Category moves. */
export async function readLoanPaidRows(client: ReadClient, loanId: LoanId): Promise<Entry[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries
     WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted'`,
    [loanId],
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}

/** The new Loan lands last in Plan order, whatever `sortOrder` it carries; it starts open. */
export function createLoanStatement(loan: Loan, now: UtcMillis): Statement {
  return {
    sql: `INSERT INTO loans (id, ${LOAN_EDIT_COLUMNS.join(', ')}, is_archived, sort_order, created_at, updated_at)
      SELECT ?, ${placeholders(LOAN_EDIT_COLUMNS.length)}, 0, COALESCE(MAX(sort_order), -1) + 1, ?, ?
      FROM loans`,
    params: [loan.id, ...loanEditParams(loan), now, now],
  };
}

/**
 * One batch for a new Loan (stories 75, 76): the Loan, its Principal row on `startOn`, and, for an
 * Installments Loan, the waiting Installments over the Principal. Throws when the plan cannot be
 * split: the form checks it first (`validateLoan`).
 */
export function createLoanStatements(
  loan: Loan,
  startOn: CivilDate,
  nextId: () => EntryId,
  now: UtcMillis,
  tax: StartTax = NO_TAX_FIELDS,
): Statement[] {
  const input = loanSplitInput(loan, loan.principal, loan.firstDueDate);
  const split = input.ok ? splitInstallments(input.value) : null;
  if (split?.ok === false) throw new Error(`The Installments cannot be split: ${split.error}.`);
  const installments = split?.value ?? [];
  return [
    createLoanStatement(loan, now),
    ...newLoanRowStatements(loan, { startOn, installments, tax }, nextId, now),
  ];
}

export interface SaveLoanInput {
  readonly current: LoanWithAmounts;
  readonly loan: Loan;
  readonly startOn: CivilDate;
  readonly rows: LoanRows;
  /** Left out, no tax column of the start row is written. */
  readonly books?: readonly Book[];
  /** Left out, the stored tax is kept. */
  readonly tax?: StartTax;
  /** Left out, no Account counts as closed. */
  readonly accounts?: readonly Account[];
}

/** What a Loan edit does to the Loan's Entries, in this order; the Loan's own row is not in it. */
export interface LoanEditRows {
  /** The first Principal row, and the waiting Installments that go. */
  readonly changed: readonly Statement[];
  /** The new waiting Installments. */
  readonly created: readonly Installment[];
  /** A changed counted or interest Category, on the payments that stay. */
  readonly categories: readonly Statement[];
  /** The waiting Installments that stay follow the Loan. After `categories`, which stamp them too. */
  readonly follow: Statement | null;
}

/**
 * The rows of an edited Loan (stories 61 to 74, plan §3 rule 5): the first Principal row's amount
 * and date; the waiting Installments (respread when the plan or amount changed, else following the
 * Loan's side, account and name); and a changed counted or interest Category on its payments.
 * `startOn` is the form's Start date.
 */
export function loanEditRows(
  { current, loan, startOn, rows, books, tax, accounts = [] }: SaveLoanInput,
  groupId: string,
  now: UtcMillis,
): LoanEditRows {
  const before = current.loan;
  // The form checks this too; the write does not trust it (an Installments plan with payments keeps its first due date).
  if (firstDueLocked({ ...before, paymentsMade: current.paymentsMade }, loan)) {
    throw new Error('The first due date is fixed once a loan has payments.');
  }
  const newAmount =
    loan.principal !== before.principal && rows.first !== null ? loan.principal : null;
  const sideChanged = loanRowsChanged(before, loan);
  const own = rows.first?.amount ?? loan.principal;
  const amount = startRowAmount(loan.principal, before.principal, own);
  const after =
    books &&
    startRowTax({
      loan,
      books,
      amount,
      wished: tax,
      stored: rows.first?.tax ? { ...rows.first.tax, amount: rows.first.amount } : null,
    });
  if (after?.ok === false) throw new Error('The tax is larger than the amount.');
  const changed: Statement[] = [];
  if (
    rows.first !== null &&
    (newAmount !== null || startOn !== rows.first.occurredOn || sideChanged || tax !== undefined)
  ) {
    const accountId = startRowAccount(loan, before, rows.first, accounts);
    const row = { id: rows.first.id, amount, accountId };
    changed.push(updatePrincipalStatement(loan, row, startOn, now, after?.value));
  }
  const plan = planLoanEdit(
    current,
    loan,
    rows.waiting,
    newAmount === null || rows.first === null ? null : { from: rows.first.amount, to: newAmount },
  );
  if (plan !== null) {
    changed.push(
      ...removeInstallmentStatements(loan.id, rows.waiting, `loan-plan:${groupId}`, now),
    );
  }
  return {
    changed,
    created: plan ?? [],
    categories: categoryStatements(before, loan, now),
    follow: plan === null && sideChanged ? updateInstallmentsStatement(loan, now) : null,
  };
}

/** One batch for an edited Loan, with nothing that holds it back: the Loan and its rows. */
export function saveLoanStatements(
  input: SaveLoanInput,
  groupId: string,
  nextId: () => EntryId,
  now: UtcMillis,
): Statement[] {
  const { loan } = input;
  const { changed, created, categories, follow } = loanEditRows(input, groupId, now);
  return [
    updateRowStatement('loans', LOAN_EDIT_COLUMNS, loanEditParams(loan), loan.id, now),
    ...changed,
    ...installmentStatements(loan, created, nextId, now),
    ...categories,
    ...(follow === null ? [] : [follow]),
  ];
}

/**
 * Archive (story 91): hides and unpins; an Installments Loan loses its waiting Installments for
 * good (each with a Delete Marker) and stores their count. No Undo. Nothing when already archived.
 */
export function archiveLoanStatements(
  loan: Loan,
  waiting: readonly WaitingInstallment[],
  groupId: string,
  now: UtcMillis,
): Statement[] {
  const plan = planArchive(loan, waiting);
  if (!plan.ok) return [];
  return [
    ...removeInstallmentStatements(loan.id, plan.value.changes, `loan-plan:${groupId}`, now),
    updateRowStatement(
      'loans',
      ['is_archived', 'is_pinned', 'archived_installment_count'],
      [1, 0, plan.value.archivedInstallmentCount],
      loan.id,
      now,
    ),
  ];
}

export interface RestoreLoanInput {
  readonly firstOn: CivilDate;
  readonly withPlan: boolean;
}

/** A Loan and its rows, as read. */
type StoredLoan = Pick<SaveLoanInput, 'current' | 'rows'>;

/** What a Restore writes: the Loan's own row, the waiting Installments that go, and the new ones. */
interface RestoredLoan {
  readonly update: Statement;
  readonly removed: readonly Statement[];
  readonly loan: Loan;
  readonly created: readonly Installment[];
}

/**
 * Restore (story 92): pins again; with the plan turned back on and a stored count, what is left
 * is spread over it from `firstOn`, else the Loan becomes Flexible. Null when not archived.
 * A new set replaces the Installments that still wait (an edit of an archived Loan stored some
 * before #671), each with a Delete Marker, as Respread does; with no new set they stay.
 * `'refused'` when `firstOn` may not be the First due date of the rows as read (`planRestore`).
 */
export function restoredLoan(
  { current: { loan, remaining, paymentsMade }, rows }: StoredLoan,
  input: RestoreLoanInput,
  groupId: string,
  now: UtcMillis,
): RestoredLoan | 'refused' | null {
  const startOn = rows.first?.occurredOn ?? null;
  const plan = planRestore(loan, { remaining, paymentsMade, startOn, ...input });
  if (!plan.ok) return plan.error === 'not-archived' ? null : 'refused';
  const { patch, created } = plan.value;
  return {
    update: updateRowStatement(
      'loans',
      [
        'is_archived',
        'is_pinned',
        'plan_kind',
        'installment_count',
        'archived_installment_count',
        'installment_payment_amount',
        ...(patch.firstDueDate ? ['first_due_date'] : []),
      ],
      [
        patch.isArchived ? 1 : 0,
        patch.isPinned ? 1 : 0,
        patch.planKind,
        patch.installmentCount,
        patch.archivedInstallmentCount,
        patch.installmentPaymentAmount,
        ...(patch.firstDueDate ? [patch.firstDueDate] : []),
      ],
      loan.id,
      now,
    ),
    removed:
      created.length === 0
        ? []
        : removeInstallmentStatements(loan.id, rows.waiting, `loan-plan:${groupId}`, now),
    loan: { ...loan, ...patch },
    created,
  };
}

/** One batch for a restored Loan, with nothing that holds it back. */
export function restoreLoanStatements(
  stored: StoredLoan,
  input: RestoreLoanInput,
  groupId: string,
  nextId: () => EntryId,
  now: UtcMillis,
): Statement[] {
  const next = restoredLoan(stored, input, groupId, now);
  if (next === null || next === 'refused') return [];
  return [
    next.update,
    ...next.removed,
    ...installmentStatements(next.loan, next.created, nextId, now),
  ];
}

/** One update per Loan whose place changed; `orderedIds` is the new Manage order. */
export function reorderLoansStatements(
  current: readonly Loan[],
  orderedIds: readonly LoanId[],
  now: UtcMillis,
): Statement[] {
  return reorderStatements('loans', current, orderedIds, now);
}
