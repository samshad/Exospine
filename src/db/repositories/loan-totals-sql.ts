import {
  type CivilDate,
  isSettled,
  type Loan,
  type LoanCurrencyTotals,
  type LoanId,
  loanRemaining,
  loanTotals,
  parseCivilDate,
  type TotalAmount,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { LOAN_PART_SQL } from './loan-part-sql';
import { WAITING_ROW } from './loan-statements';
import { DUE_DATE, POSTED, readSafeSum, safeSum } from './sql-fragment';

/** A Loan with the numbers every list and page shows (02 §4.8.5). */
export interface LoanWithAmounts {
  readonly loan: Loan;
  readonly started: TotalAmount;
  readonly paid: TotalAmount;
  readonly forgiven: TotalAmount;
  readonly remaining: TotalAmount;
  readonly settled: boolean;
  /** How many Posted loan payments (the rows Paid sums), Installment-backed or plain. */
  readonly paymentsMade: number;
  /** The interest of the Posted payments, which Paid leaves out. */
  readonly interestPaid: TotalAmount;
  /** A Posted or waiting payment has interest. */
  readonly hasInterest: boolean;
  /** The Posted loan rows besides the first Principal row: more, payment and forgiveness rows. */
  readonly otherRows: number;
  /** The Start date: the first Principal row's date; null when the Loan has no Principal row. */
  readonly startDate: CivilDate | null;
  /** The soonest waiting Installment's due date; null for none. */
  readonly nextDue: CivilDate | null;
}

interface SumRow extends Record<string, string | number | null> {
  loan_id: string;
  kind: string;
  n: number;
  total: number | null;
  total_too_large: number;
  interest: number | null;
  interest_too_large: number;
  first_on: string | null;
}

interface WaitingRow extends Record<string, string | number | null> {
  loan_id: string;
  next_due: string | null;
  has_interest: number | null;
}

/** What the waiting Installments of one Loan say. */
interface Waiting {
  readonly nextDue: CivilDate | null;
  readonly hasInterest: boolean;
}

interface Sums {
  principal: { total: TotalAmount; rows: number; firstOn: CivilDate | null };
  paid: { total: TotalAmount; rows: number; interest: TotalAmount };
  forgiven: TotalAmount;
  /** Posted rows besides the first Principal row. */
  otherRows: number;
}

/**
 * Per Loan, the Posted rows of each kind in the Loan's currency, their Loan parts and their interest
 * summed exactly in SQL (the rules of `loanPartOf`, `loanStarted`, `loanPaid`, `loanPaymentsMade`
 * and `loanForgiven`). `loanId` narrows to one Loan; `asOf` keeps only the rows on or before that
 * day.
 */
async function readSums(
  client: ReadClient,
  loanId: LoanId | null,
  asOf: CivilDate | null,
): Promise<Map<string, Sums>> {
  const rows = await client.query<SumRow>(
    `SELECT e.loan_id AS loan_id, e.kind AS kind, COUNT(*) AS n, MIN(e.occurred_on) AS first_on,
            ${safeSum(LOAN_PART_SQL, 'total')},
            ${safeSum('COALESCE(e.loan_interest_amount, 0)', 'interest')}
     FROM entries e JOIN loans l ON l.id = e.loan_id
     WHERE e.${POSTED} AND e.currency = l.currency
       AND e.kind IN ('loan-principal', 'loan-payment', 'loan-forgiveness')
       ${loanId === null ? '' : 'AND e.loan_id = ?'}
       ${asOf === null ? '' : 'AND e.occurred_on <= ?'}
     GROUP BY e.loan_id, e.kind`,
    [...(loanId === null ? [] : [loanId]), ...(asOf === null ? [] : [asOf])],
  );
  const sums = new Map<string, Sums>();
  for (const row of rows) {
    const entry = sums.get(row.loan_id) ?? {
      principal: { total: 0, rows: 0, firstOn: null },
      paid: { total: 0, rows: 0, interest: 0 },
      forgiven: 0,
      otherRows: 0,
    };
    const total = readSafeSum(row.total, row.total_too_large);
    if (row.kind === 'loan-principal') {
      const first = row.first_on === null ? null : parseCivilDate(row.first_on);
      entry.principal = { total, rows: row.n, firstOn: first?.ok === true ? first.value : null };
    }
    entry.otherRows += row.kind === 'loan-principal' ? row.n - 1 : row.n;
    if (row.kind === 'loan-payment') {
      const interest = readSafeSum(row.interest, row.interest_too_large);
      entry.paid = { total, rows: row.n, interest };
    }
    if (row.kind === 'loan-forgiveness') entry.forgiven = total;
    sums.set(row.loan_id, entry);
  }
  return sums;
}

/** Per Loan with a waiting Installment: the soonest due date, and whether one has interest. */
async function readWaiting(
  client: ReadClient,
  loanId: LoanId | null,
): Promise<Map<string, Waiting>> {
  const rows = await client.query<WaitingRow>(
    `SELECT loan_id, MIN(${DUE_DATE}) AS next_due,
            MAX(e.loan_interest_amount > 0) AS has_interest
     FROM entries e
     WHERE ${WAITING_ROW} AND loan_id IS NOT NULL
       ${loanId === null ? '' : 'AND loan_id = ?'}
     GROUP BY loan_id`,
    loanId === null ? [] : [loanId],
  );
  const waiting = new Map<string, Waiting>();
  for (const row of rows) {
    const date = row.next_due === null ? null : parseCivilDate(row.next_due);
    waiting.set(row.loan_id, {
      nextDue: date?.ok === true ? date.value : null,
      hasInterest: row.has_interest === 1,
    });
  }
  return waiting;
}

/**
 * Each Loan with Started, Paid, Forgiven, Remaining, settled and its next due date, from SQL sums.
 * With `asOf` the amounts are those on that day, and a Loan with no Principal row by then started
 * later, so it counts 0 (the `loan.principal` fallback applies only without `asOf`).
 */
export async function withLoanAmounts(
  client: ReadClient,
  loans: readonly Loan[],
  loanId: LoanId | null = null,
  asOf: CivilDate | null = null,
): Promise<LoanWithAmounts[]> {
  if (loans.length === 0) return [];
  const [sums, waiting] = await Promise.all([
    readSums(client, loanId, asOf),
    readWaiting(client, loanId),
  ]);
  return loans.map((loan) => {
    const found = sums.get(loan.id);
    const noPrincipal = found === undefined || found.principal.rows === 0;
    const started = noPrincipal ? (asOf === null ? loan.principal : 0) : found.principal.total;
    const paid = found?.paid.total ?? 0;
    const forgiven = found?.forgiven ?? 0;
    const remaining = loanRemaining(started, paid, forgiven);
    const interestPaid = found?.paid.interest ?? 0;
    const ahead = waiting.get(loan.id);
    return {
      loan,
      started,
      paid,
      forgiven,
      remaining,
      settled: isSettled(remaining),
      paymentsMade: found?.paid.rows ?? 0,
      interestPaid,
      hasInterest: interestPaid !== 0 || ahead?.hasInterest === true,
      otherRows: found?.otherRows ?? 0,
      startDate: found?.principal.firstOn ?? null,
      nextDue: ahead?.nextDue ?? null,
    };
  });
}

/** Lent and Borrowed per currency over every Loan given, archived unsettled ones included (story 56). */
export function totalsOfLoans(rows: readonly LoanWithAmounts[]): LoanCurrencyTotals[] {
  return loanTotals(
    rows.map((row) => ({
      direction: row.loan.direction,
      currency: row.loan.currency,
      remaining: row.remaining,
      nextDue: row.nextDue,
    })),
  );
}
