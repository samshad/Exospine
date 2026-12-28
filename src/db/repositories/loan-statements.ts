import {
  type CivilDate,
  type Entry,
  type EntryId,
  countedCategoryFor,
  entryDefaults,
  type Installment,
  type InstallmentChange,
  type Loan,
  type LoanId,
  type LoanRowDraft,
  type MinorUnits,
  NO_TAX_FIELDS,
  paymentCategoryFor,
  paymentDirection,
  principalDirection,
  type StartTax,
  type UtcMillis,
  type WaitingInstallment,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { createEntryStatement } from './entries-repository';
import { guardedMarkerStatement } from './marker-statements';
import { SET_STAMP } from './sql-fragment';

type RowFields = Pick<Entry, 'id' | 'kind' | 'direction' | 'status' | 'amount' | 'occurredOn'> &
  Partial<
    Pick<
      Entry,
      'categoryId' | 'scheduleKind' | 'dueOn' | 'title' | 'accountId' | 'loanInterestAmount'
    >
  >;

/** A loan row: the Loan's account, Book and currency, titled with its name (plan §10 item 14). */
function loanEntry(loan: Loan, fields: RowFields, now: UtcMillis): Entry {
  return {
    ...entryDefaults(now),
    accountId: loan.accountId,
    categoryId: null,
    subcategoryId: null,
    currency: loan.currency,
    title: loan.name,
    note: '',
    bookId: loan.bookId,
    ...fields,
    loanId: loan.id,
  };
}

/** The first Principal row: on the start date, with the account when the money went into one. */
export function principalEntry(
  loan: Loan,
  id: EntryId,
  startOn: CivilDate,
  now: UtcMillis,
  tax: StartTax = NO_TAX_FIELDS,
): Entry {
  const row = loanEntry(
    loan,
    {
      id,
      kind: 'loan-principal',
      direction: principalDirection(loan),
      status: 'posted',
      amount: loan.principal,
      occurredOn: startOn,
    },
    now,
  );
  return { ...row, ...tax };
}

/** One waiting Installment: an Upcoming Scheduled payment, Auto-pay off (ADR 0030). */
export function installmentEntry(
  loan: Loan,
  id: EntryId,
  installment: Installment,
  now: UtcMillis,
): Entry {
  return loanEntry(
    loan,
    {
      id,
      kind: 'loan-payment',
      direction: paymentDirection(loan),
      status: 'scheduled',
      amount: installment.amount,
      occurredOn: installment.dueOn,
      loanInterestAmount: installment.interest,
      categoryId: paymentCategoryFor(loan, installment.interest),
      scheduleKind: 'upcoming',
      dueOn: installment.dueOn,
    },
    now,
  );
}

/** A Posted payment, forgiveness or more row from a domain draft: the one place those rows are made. */
export function draftEntry(loan: Loan, draft: LoanRowDraft, id: EntryId, now: UtcMillis): Entry {
  return loanEntry(
    loan,
    {
      id,
      kind: draft.kind,
      direction: draft.direction,
      status: 'posted',
      amount: draft.amount,
      occurredOn: draft.occurredOn,
      title: draft.title,
      accountId: draft.accountId,
      categoryId: draft.categoryId,
      loanInterestAmount: draft.loanInterestAmount,
    },
    now,
  );
}

/** The Principal row and the waiting Installments of a new plan, as inserts (the one place loan rows are made). */
export function newLoanRowStatements(
  loan: Loan,
  plan: { startOn: CivilDate; installments: readonly Installment[]; tax?: StartTax },
  nextId: () => EntryId,
  now: UtcMillis,
): Statement[] {
  return [
    createEntryStatement(principalEntry(loan, nextId(), plan.startOn, now, plan.tax)),
    ...installmentStatements(loan, plan.installments, nextId, now),
  ];
}

/** Inserts of waiting Installments. */
export function installmentStatements(
  loan: Loan,
  installments: readonly Installment[],
  nextId: () => EntryId,
  now: UtcMillis,
): Statement[] {
  return installments.map((installment) =>
    createEntryStatement(installmentEntry(loan, nextId(), installment, now)),
  );
}

/** A waiting Installment: a scheduled Loan payment. */
export const WAITING_ROW = `kind = 'loan-payment' AND status = 'scheduled'`;

/** A Loan's waiting Installments (`?` is the Loan id). */
export const WAITING_OF_LOAN = `loan_id = ? AND ${WAITING_ROW}`;

/** Which Principal row of a Loan is the first: earliest date, then creation, then id. */
const FIRST_PRINCIPAL_ORDER = 'occurred_on, created_at, id';

/**
 * A Loan's first Principal row as a one-column subquery, so every reader picks the same row (`?` is
 * the Loan id).
 */
export const FIRST_PRINCIPAL_OF_LOAN = `SELECT id FROM entries WHERE loan_id = ? AND kind = 'loan-principal'
  ORDER BY ${FIRST_PRINCIPAL_ORDER} LIMIT 1`;

/**
 * The first Principal row of every Loan (its id, Loan and Book), for a read over many rows. It names
 * no outer row, so SQLite reads the ledger once for it and not once per Loan (`entries` has no index on `loan_id`).
 */
export const FIRST_PRINCIPALS = `SELECT id, loan_id, book_id FROM (
  SELECT id, loan_id, book_id, ROW_NUMBER() OVER (PARTITION BY loan_id ORDER BY ${FIRST_PRINCIPAL_ORDER}) AS place
  FROM entries WHERE kind = 'loan-principal' AND loan_id IS NOT NULL) WHERE place = 1`;

/** Removes waiting Installments for good, each with its Delete Marker `<prefix>:entries:<id>` (02 §5.2.5). */
export function removeInstallmentStatements(
  loanId: LoanId,
  waiting: readonly Pick<WaitingInstallment, 'id'>[],
  prefix: string,
  now: UtcMillis,
): Statement[] {
  return waiting.flatMap(({ id }) => [
    guardedMarkerStatement(
      { id: `${prefix}:entries:${id}`, tableName: 'entries', rowId: id },
      now,
      `FROM entries WHERE id = ? AND ${WAITING_OF_LOAN}`,
      [id, loanId],
    ),
    {
      sql: `DELETE FROM entries WHERE id = ? AND ${WAITING_OF_LOAN}`,
      params: [id, loanId],
    },
  ]);
}

/**
 * What a plan does to waiting Installments: a changed amount and interest are written (and
 * stamped), with the Category and Subcategory of `changedPaymentCategory`. A removed one goes for
 * good with its Delete Marker `<prefix>:entries:<id>`.
 */
export function installmentChangeStatements(
  loan: Loan,
  changes: readonly InstallmentChange[],
  prefix: string,
  now: UtcMillis,
): Statement[] {
  return [
    ...removeInstallmentStatements(
      loan.id,
      changes.filter(({ amount }) => amount === null),
      prefix,
      now,
    ),
    ...changes.flatMap((change) => {
      if (change.amount === null) return [];
      const { id, amount, interest } = change;
      const categoryId = paymentCategoryFor(loan, interest);
      // With no interest before (the stored value) and none after, both stay as they are.
      const none = interest ? 0 : 1;
      const keep = '? AND COALESCE(loan_interest_amount, 0) = 0';
      return [
        {
          sql: `UPDATE entries SET amount = ?, loan_interest_amount = ?,
              subcategory_id = CASE WHEN (${keep}) OR category_id IS ? THEN subcategory_id END,
              category_id = CASE WHEN ${keep} THEN category_id ELSE ? END, ${SET_STAMP}
            WHERE id = ? AND ${WAITING_OF_LOAN}`,
          params: [amount, interest, none, categoryId, none, categoryId, now, id, loan.id],
        },
      ];
    }),
  ];
}

/**
 * The Principal row follows the Loan: its amount (only when the form changed it), its date, and
 * the Loan's side, account, currency, Book and name. Other columns stay as stored.
 */
export function updatePrincipalStatement(
  loan: Loan,
  row: { id: string; amount: MinorUnits },
  startOn: CivilDate,
  now: UtcMillis,
  tax?: StartTax,
): Statement {
  return {
    sql: `UPDATE entries SET amount = ?, occurred_on = ?,
        ${tax ? 'tax_rate_id = ?, tax_label = ?, tax_rate = ?, tax_amount = ?, tax_is_manual = ?,' : ''} direction = ?, account_id = ?,
        currency = ?, book_id = ?, title = ?, ${SET_STAMP}
      WHERE id = ? AND loan_id = ? AND kind = 'loan-principal'`,
    params: [
      row.amount,
      startOn,
      ...(tax
        ? [tax.taxRateId, tax.taxLabel, tax.taxRate, tax.taxAmount, tax.taxIsManual ? 1 : 0]
        : []),
      principalDirection(loan),
      loan.accountId,
      loan.currency,
      loan.bookId,
      loan.name,
      now,
      row.id,
      loan.id,
    ],
  };
}

/**
 * The waiting Installments follow the Loan's side, account, currency, Book, name and Category: with
 * interest the interest one, else the counted one.
 */
export function updateInstallmentsStatement(loan: Loan, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET direction = ?, account_id = ?,
        category_id = CASE WHEN loan_interest_amount IS NULL THEN ? ELSE ? END, currency = ?,
        book_id = ?, title = ?, ${SET_STAMP}
      WHERE ${WAITING_OF_LOAN}`,
    params: [
      paymentDirection(loan),
      loan.accountId,
      countedCategoryFor(loan),
      loan.interestCategoryId,
      loan.currency,
      loan.bookId,
      loan.name,
      now,
      loan.id,
    ],
  };
}

/**
 * A changed counted Category moves every payment of a No-account Loan (waiting Installments
 * included) to it, in the same write (ADR 0036). A Subcategory link is dropped with it.
 */
export function countedCategoryStatement(loan: Loan, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET category_id = ?, subcategory_id = NULL, ${SET_STAMP}
      WHERE loan_id = ? AND kind = 'loan-payment'`,
    params: [countedCategoryFor(loan), now, loan.id],
  };
}
