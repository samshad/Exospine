import type { Account, Loan, LoanStartRow } from '@/domain';
import { useState } from 'react';

import { type LoanFixed, loanFixed } from '../model/loan-fixed';

interface LoanQuery {
  readonly data: { readonly loan: Loan } | null | undefined;
  readonly isFetching: boolean;
}

interface LoanRowsQuery {
  readonly data: { readonly first: Pick<LoanStartRow, 'amount' | 'accountId'> | null } | undefined;
  readonly isFetching: boolean;
}

/**
 * The lock of the Loan form. The Loan and its rows are two queries that a save makes stale at once
 * and that end one after the other, so while either is fetching, the last settled pair is judged:
 * a new Loan beside old rows would look like a gone start. A settled read is always judged as it
 * is, so a start entry deleted elsewhere, or a refused save, shows the true lock once both end.
 */
export function useLoanFixed(
  query: LoanQuery,
  rowsQuery: LoanRowsQuery,
  accounts: readonly Account[],
): LoanFixed {
  // Never the Loan of `sumsOfFirstRow`: it has the first row's amount, so the lock would never hold.
  const live = { loan: query.data?.loan ?? null, rows: rowsQuery.data };
  const settled = !query.isFetching && !rowsQuery.isFetching;
  const [held, setHeld] = useState(live);
  if (settled && (held.loan !== live.loan || held.rows !== live.rows)) setHeld(live);
  // A pair still loading is never held on to, so a form just loaded misses no lock.
  const complete = held.loan !== null && held.rows !== undefined;
  const pair = !settled && complete ? held : live;
  return loanFixed(pair.loan, pair.rows?.first ?? null, accounts);
}
