import { type LoanRestoreFacts, parseLoanId, type RecentlyDeletedItem } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { readLoanRows } from './loan-rows-read';
import { getLoan } from './loans-repository';

/** The live Loans that the Entries in `bin` name, with what a restore is checked against. */
export async function loanRestoreFacts(
  client: ReadClient,
  bin: readonly RecentlyDeletedItem[],
): Promise<LoanRestoreFacts[]> {
  const ids = new Set<string>();
  for (const item of bin) {
    if (item.payload.type === 'entry' && item.payload.entry.loanId !== null) {
      ids.add(item.payload.entry.loanId);
    }
  }
  const facts = await Promise.all(
    [...ids].map(async (text) => {
      const id = parseLoanId(text);
      if (!id.ok) return [];
      const found = await getLoan(client, id.value);
      if (found === null) return [];
      // The first Principal row (the one `usage-repository` leaves out of its use), as saves read it.
      const { first, waiting } = await readLoanRows(client, id.value);
      const start =
        first === null
          ? null
          : {
              rowId: first.id,
              date: first.occurredOn,
              amount: first.amount,
              createdAt: first.createdAt,
              hasTax: first.hasTax,
            };
      const { loan, remaining, started, paid, forgiven } = found;
      return [{ loan, remaining, started, paid, forgiven, start, waiting }];
    }),
  );
  return facts.flat();
}
