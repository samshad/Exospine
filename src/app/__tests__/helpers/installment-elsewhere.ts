import type { Statement } from '@/db';
import type { ReadClient } from '@/db/client/db-client';
import { payLoan } from '@/db/repositories/loan-actions-repository';
import { readLoanRows } from '@/db/repositories/loan-rows-read';
import { saveLoanStatements } from '@/db/repositories/loan-writes-repository';
import { getLoan } from '@/db/repositories/loans-repository';
import { type CivilDate, type EntryId, type LoanId, utcMillis } from '@/domain';

const LOAN = 'l1' as LoanId;

/** What another tab writes when it pays the Installment `paying` of `installmentLoanSeed`. */
export async function paidElsewhere(
  client: ReadClient,
  paying: string,
): Promise<readonly Statement[]> {
  const today = '2026-12-12' as CivilDate;
  const outcome = await payLoan(
    client,
    {
      loanId: LOAN,
      seen: null,
      amount: 25000,
      date: today,
      today,
      accountId: null,
      paying: paying as EntryId,
      exact: true,
    },
    { nextId: () => 'elsewhere' as EntryId, groupId: 'elsewhere', now: utcMillis(Date.now()) },
  );
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.value.statements;
}

/** What another tab writes when it gives that Loan 5 Installments, which replaces those that wait. */
export async function editedElsewhere(client: ReadClient): Promise<readonly Statement[]> {
  const current = await getLoan(client, LOAN);
  if (current === null) throw new Error('no Loan');
  const loan = { ...current.loan, installmentCount: 5 };
  const rows = await readLoanRows(client, LOAN);
  let count = 0;
  return saveLoanStatements(
    { current, loan, startOn: '2026-11-01' as CivilDate, rows },
    'edited',
    () => `new${String((count += 1))}` as EntryId,
    utcMillis(Date.now()),
  );
}
