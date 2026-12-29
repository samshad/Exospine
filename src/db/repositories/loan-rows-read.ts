import {
  type AccountId,
  type CivilDate,
  type Entry,
  type LoanId,
  minorUnits,
  type StartTax,
  type MinorUnits,
  parseCivilDate,
  parseEntryId,
  utcMillis,
  type UtcMillis,
  type WaitingInstallment,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { FIRST_PRINCIPAL_OF_LOAN, WAITING_OF_LOAN } from './loan-statements';
import { TAX_SET_SQL } from './report-narrowing-sql';
import { DUE_DATE } from './sql-fragment';

/** The first Principal row and the waiting Installments of a Loan, as stored. */
export interface LoanRows {
  readonly first: {
    readonly id: string;
    readonly amount: MinorUnits;
    readonly occurredOn: CivilDate;
    readonly createdAt: UtcMillis;
    /** See `LoanStartRow.madeWithLoan`. */
    readonly madeWithLoan: boolean;
    readonly hasTax: boolean;
    readonly tax?: StartTax;
    readonly accountId?: AccountId | null;
  } | null;
  /** See `StoredPlan.moreOn`. */
  readonly moreOn: CivilDate | null;
  /** With their stored times: the same `createdAt` is the same payment plan. */
  readonly waiting: readonly (WaitingInstallment & Pick<Entry, 'createdAt' | 'updatedAt'>)[];
}

interface RowsRow extends Record<string, string | number | null> {
  created_at: number;
  updated_at: number;
  id: string;
  kind: string;
  amount: number;
  occurred_on: string;
  loan_interest_amount: number | null;
  /** The date the row is due, read by `DUE_DATE`. */
  due_on: string;
  first_id: string | null;
  /** The Loan's own `created_at`; null when the Loan is not there. */
  loan_created_at: number | null;
  /** 1 when the row has a tax rate or amount. */
  taxed: number;
}

/**
 * Reads what a save, archive or restore changes: the first Principal row (earliest date), the date
 * of the one after it, and the waiting Installments.
 */
export async function readLoanRows(client: ReadClient, loanId: LoanId): Promise<LoanRows> {
  const rows = await client.query<RowsRow>(
    `SELECT id, kind, amount, occurred_on, loan_interest_amount, ${DUE_DATE} AS due_on, created_at, updated_at,
       ${TAX_SET_SQL} AS taxed,
       (${FIRST_PRINCIPAL_OF_LOAN}) AS first_id,
       (SELECT created_at FROM loans WHERE id = ?) AS loan_created_at
     FROM entries e
     WHERE id = (${FIRST_PRINCIPAL_OF_LOAN}) OR id = (${FIRST_PRINCIPAL_OF_LOAN} OFFSET 1)
       OR (${WAITING_OF_LOAN})
     ORDER BY occurred_on, created_at, id`,
    [loanId, loanId, loanId, loanId, loanId],
  );
  let first: LoanRows['first'] = null;
  let moreOn: CivilDate | null = null;
  const waiting: LoanRows['waiting'][number][] = [];
  for (const row of rows) {
    const id = parseEntryId(row.id);
    const amount = minorUnits(row.amount);
    const occurredOn = parseCivilDate(row.occurred_on);
    if (!id.ok || !amount.ok || !occurredOn.ok) continue;
    if (row.kind === 'loan-principal') {
      if (row.id === row.first_id) {
        first = {
          id: id.value,
          amount: amount.value,
          occurredOn: occurredOn.value,
          createdAt: utcMillis(row.created_at),
          madeWithLoan: row.created_at === row.loan_created_at,
          hasTax: row.taxed === 1,
        };
      } else {
        moreOn = occurredOn.value;
      }
    } else {
      const dueOn = parseCivilDate(row.due_on);
      if (!dueOn.ok) continue;
      // Zero or an unreadable value is no interest, as in `rowToEntry`: the row must not go missing.
      const interest = minorUnits(row.loan_interest_amount ?? 0);
      waiting.push({
        id: id.value,
        dueOn: dueOn.value,
        amount: amount.value,
        interest: interest.ok && interest.value !== 0 ? interest.value : null,
        createdAt: utcMillis(row.created_at),
        updatedAt: utcMillis(row.updated_at),
      });
    }
  }
  // Without a start row that can be read, no date is judged.
  return { first, moreOn: first === null ? null : moreOn, waiting };
}
