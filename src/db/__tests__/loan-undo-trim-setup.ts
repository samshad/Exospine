import { type Loan, type LoanUndo, utcMillis } from '@/domain';

import type { DbClient } from '../client/db-client';
import {
  type LoanActionOutcome,
  payLoan,
  respreadLoan,
} from '../repositories/loan-actions-repository';
import { undoLoanAction } from '../repositories/loan-undo-repository';
import { date, envAt, INSTALLMENTS, LOAN, loanRows, openLoan, TODAY } from './loan-action-setup';

/** Writes an action and gives its Undo record. */
export async function write(client: DbClient, outcome: LoanActionOutcome): Promise<LoanUndo> {
  if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
  await client.transaction(outcome.value.statements);
  return outcome.value.undo;
}

/** Record Payment of `amount` cents at time `at`, on the soonest waiting Installment. */
export const record = async (client: DbClient, amount: number, at: number, group: string) =>
  write(
    client,
    await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount,
        date: TODAY,
        today: TODAY,
        accountId: null,
        paying: null,
      },
      envAt(at, group),
    ),
  );

/** 1,000.00: the three first Installments are paid, 250.00 due on 10 Apr 2027 waits. */
export async function openOneLeft(overrides: Partial<Loan> = {}): Promise<DbClient> {
  const client = await openLoan({ ...INSTALLMENTS, ...overrides });
  await client.transaction([
    {
      sql: `UPDATE entries SET status = 'posted', due_on = NULL, schedule_kind = NULL
        WHERE kind = 'loan-payment' AND occurred_on < '2027-04-01'`,
      params: [],
    },
  ]);
  return client;
}

/**
 * A payment of 100.00 on the last waiting Installment, then a Respread from its due date: a new row
 * of 150.00 waits. Gives the Undo record of the payment.
 */
export async function paidThenRespread(client: DbClient): Promise<LoanUndo> {
  const paid = await record(client, 10000, 100, 'a');
  await write(
    client,
    await respreadLoan(client, { loanId: LOAN, firstOn: date('2027-04-10') }, envAt(150, 'b')),
  );
  return paid;
}

/** The Undo of `undo` at time 200, not yet written. */
export async function planUndo(client: DbClient, undo: LoanUndo) {
  const plan = await undoLoanAction(client, undo, 'u', utcMillis(200));
  if (!plan.ok) throw new Error(`refused: ${plan.error}`);
  return plan.value;
}

export const runUndo = async (client: DbClient, undo: LoanUndo) => {
  await client.transaction(await planUndo(client, undo));
};

/** What waits, as amount and due date, soonest first and then oldest first. */
export const waits = (client: DbClient) =>
  client.query<{ amount: number; due_on: string }>(
    `SELECT amount, due_on FROM entries WHERE loan_id = 'loan-1' AND status = 'scheduled'
     ORDER BY due_on, created_at, id`,
  );

/** Every stored Entry and Delete Marker, every column. */
export async function everything(client: DbClient) {
  const [entries, markers] = await Promise.all([
    client.query('SELECT * FROM entries ORDER BY id'),
    client.query('SELECT * FROM delete_markers ORDER BY id'),
  ]);
  return { entries, markers };
}

/** The status and amount of each Loan row, sorted: what the Loan holds, without ids. */
export const held = async (client: DbClient) =>
  (await loanRows(client)).map((row) => `${row.kind} ${row.status} ${String(row.amount)}`).sort();
