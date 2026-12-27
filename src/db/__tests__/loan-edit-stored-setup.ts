/** A Loan as stored, and an edit of it saved by the real check and the real write (#690). */
import {
  type CategoryId,
  checkLoanEdit,
  type CivilDate,
  editedInstallments,
  type EntryId,
  type Installment,
  type Loan,
  type LoanEditWish,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { loanEditStatements, readLoanEdit } from '../repositories/loan-save-repository';
import { migrate } from '../schema/migrate';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

const opened: DbClient[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((client) => client.close()));
});

export const LOAN = 'loan-1' as LoanId;
export const day = (value: string) => value as CivilDate;
export const money = (value: number) => value as MinorUnits;
export const START = day('2026-12-01');

/** One stored row: the id, its amount and its date. */
export type Row = readonly [id: string, amount: number, date: string];

export interface Stored {
  readonly principal: number;
  /** Lent later, one row each. */
  readonly more?: readonly Row[];
  readonly paid?: readonly Row[];
  readonly waiting: readonly Row[];
}

export const principalRow = ([id, amount, date]: Row) =>
  createEntryStatement(
    loanRow(id, LOAN, 'loan-principal', amount, {
      accountId: null,
      direction: 'outflow',
      occurredOn: day(date),
    }),
  );

export const paymentRow = ([id, amount, date]: Row, status: 'posted' | 'scheduled' = 'posted') =>
  createEntryStatement(
    loanRow(id, LOAN, 'loan-payment', amount, {
      accountId: null,
      direction: 'inflow',
      status,
      occurredOn: day(date),
    }),
  );

/** A monthly plan of 4 from 10 January 2027, with exactly these rows. */
export async function open({ principal, more = [], paid = [], waiting }: Stored) {
  const client = await createMemoryClient();
  opened.push(client);
  await migrate(client);
  const loan = testLoan({
    principal: money(principal),
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2027-01-10'),
    countedCategoryId: 'cat-groceries' as CategoryId,
  });
  await client.transaction([
    loanStatement(loan),
    principalRow(['start', principal, START]),
    ...more.map(principalRow),
    ...paid.map((row) => paymentRow(row)),
    ...waiting.map((row) => paymentRow(row, 'scheduled')),
  ]);
  return client;
}

const line = (date: string, amount: number) => `${date} ${String(amount)}`;

/** The waiting rows as stored, "date amount". */
export const waitingRows = async (client: DbClient) =>
  (
    await client.query<{ occurred_on: string; amount: number }>(
      `SELECT occurred_on, amount FROM entries
       WHERE loan_id = 'loan-1' AND status = 'scheduled' ORDER BY occurred_on, id`,
    )
  ).map((row) => line(row.occurred_on, row.amount));

export const plannedSum = (rows: readonly string[]) =>
  rows.reduce((sum, row) => sum + Number(row.split(' ')[1]), 0);

export const storedTerms = async (client: DbClient) =>
  (
    await client.query(
      `SELECT principal, installment_count, interval_unit, interval_count, first_due_date
       FROM loans WHERE id = 'loan-1'`,
    )
  )[0];

export async function readBasis(client: DbClient) {
  const basis = await readLoanEdit(client, LOAN);
  if (basis === null) throw new Error('missing loan');
  return basis;
}

export const previewText = (plan: readonly Installment[] | null) =>
  plan?.map((row) => line(row.dueOn, row.amount)) ?? null;

export const env = (groupId: string) => {
  let n = 0;
  return { groupId, nextId: () => `${groupId}-${String((n += 1))}` as EntryId, now: utcMillis(9) };
};

/** One edit as the app sends it: checked on a fresh read, with its preview and statements. */
export async function planEdit(client: DbClient, change: Partial<Loan>) {
  const basis = await readBasis(client);
  const { sums, waiting } = basis.read;
  const wish: LoanEditWish = { loan: { ...sums.loan, ...change }, startOn: START };
  const checked = checkLoanEdit(wish, basis.read, basis.lists);
  if (!checked.ok) throw new Error(JSON.stringify(checked.error));
  const written = checked.value;
  const statements = loanEditStatements(basis, { loan: written, startOn: START }, env('new'));
  const preview = previewText(editedInstallments(sums, wish.loan, waiting));
  return { statements, preview, wish, written, first: basis.read };
}

/** Saves the edit; what the preview showed and what is stored then. */
export async function save(client: DbClient, change: Partial<Loan>) {
  const { statements, preview } = await planEdit(client, change);
  await client.transaction(statements);
  return { preview, stored: await waitingRows(client) };
}
