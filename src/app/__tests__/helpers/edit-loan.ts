import { newEntryId } from '@/db';
import { realEdit } from '@/db/__tests__/loan-real-writes';
import type { DbClient } from '@/db/client/db-client';
import { type Loan, type LoanId, utcMillis } from '@/domain';

/** Edits Loan `l1` as its editor does, but the lists on the screen still show the old one. */
export async function editLoan(
  client: Pick<DbClient, 'query' | 'transaction'>,
  change: Partial<Loan>,
) {
  const env = {
    groupId: 'edit',
    nextId: newEntryId,
    now: utcMillis(Date.now()),
    stamp: 'now' as const,
  };
  await client.transaction(await realEdit(client, 'l1' as LoanId, change, env));
}
