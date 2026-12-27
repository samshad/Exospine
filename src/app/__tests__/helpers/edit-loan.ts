import { newEntryId } from '@/db';
import type { DbClient } from '@/db/client/db-client';
import { readLoanRows } from '@/db/repositories/loan-rows-read';
import { saveLoanStatements } from '@/db/repositories/loan-writes-repository';
import { getLoan } from '@/db/repositories/loans-repository';
import { type Loan, type LoanId, utcMillis } from '@/domain';

/** Edits Loan `l1` as its editor does, but the lists on the screen still show the old one. */
export async function editLoan(
  client: Pick<DbClient, 'query' | 'transaction'>,
  change: Partial<Loan>,
) {
  const id = 'l1' as LoanId;
  const [current, rows] = await Promise.all([getLoan(client, id), readLoanRows(client, id)]);
  if (current === null || rows.first === null) throw new Error('fixture');
  const loan = { ...current.loan, ...change };
  const input = { current, loan, startOn: rows.first.occurredOn, rows };
  await client.transaction(saveLoanStatements(input, 'edit', newEntryId, utcMillis(Date.now())));
}
