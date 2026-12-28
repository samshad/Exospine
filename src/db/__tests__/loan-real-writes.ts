/** The statements of an edit or a Restore of a stored Loan, built by the writers the app uses. */
import type { CivilDate, Loan, LoanId } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import type { LoanActionEnv } from '../repositories/loan-actions-repository';
import { loanEditStatements, readLoanEdit } from '../repositories/loan-save-repository';
import { readLoanSwitch, restoreWhenUnchanged } from '../repositories/loan-switch-repository';
import type { RestoreLoanInput } from '../repositories/loan-writes-repository';

/** An edit of the Loan as stored now; without `startOn` it keeps the date of the first row. */
export async function realEdit(
  client: ReadClient,
  loanId: LoanId,
  change: Partial<Loan>,
  env: LoanActionEnv,
  startOn?: CivilDate,
): Promise<Statement[]> {
  const basis = await readLoanEdit(client, loanId);
  if (basis === null) throw new Error('No Loan to edit.');
  const from = startOn ?? basis.rows.first?.occurredOn;
  if (from === undefined) throw new Error('The Loan has no first row.');
  const loan = { ...basis.read.sums.loan, ...change };
  return loanEditStatements(basis, { loan, startOn: from }, env);
}

/** A Restore of the archived Loan as stored now; throws when it would write nothing. */
export async function realRestore(
  client: ReadClient,
  loanId: LoanId,
  input: RestoreLoanInput,
  { groupId, nextId, now }: LoanActionEnv,
): Promise<Statement[]> {
  const basis = await readLoanSwitch(client, loanId);
  if (basis === null) throw new Error('No Loan to restore: it is gone.');
  const plan = restoreWhenUnchanged(basis, input, groupId, nextId, now);
  if (plan.refused) throw new Error('The Restore is refused.');
  if (plan.statements.length === 0) throw new Error('The Restore has nothing to write.');
  return plan.statements;
}
