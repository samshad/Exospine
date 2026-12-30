import type { Statement } from '@/db';
import { realEdit } from '@/db/__tests__/loan-real-writes';
import type { ReadClient } from '@/db/client/db-client';
import { payLoan } from '@/db/repositories/loan-actions-repository';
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
    {
      nextId: () => 'elsewhere' as EntryId,
      groupId: 'elsewhere',
      now: utcMillis(Date.now()),
      stamp: 'now',
    },
  );
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.value.statements;
}

/** What another tab writes when it gives that Loan 5 Installments, which replaces those that wait. */
export async function editedElsewhere(client: ReadClient): Promise<readonly Statement[]> {
  let count = 0;
  const nextId = () => `new${String((count += 1))}` as EntryId;
  const env = { groupId: 'edited', nextId, now: utcMillis(Date.now()), stamp: 'now' as const };
  return realEdit(client, LOAN, { installmentCount: 5 }, env, '2026-11-01' as CivilDate);
}
