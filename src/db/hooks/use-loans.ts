import {
  type InfiniteData,
  type QueryKey,
  skipToken,
  type UseInfiniteQueryResult,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';

import type {
  BookScope,
  CivilDate,
  LoanCurrencyTotals,
  EntryId,
  LoanId,
  WaitingInstallment,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import {
  getLoan,
  listArchivedLoans,
  listFinancedStartIds,
  listLoanEntriesPage,
  loanEntryCount,
  listLoans,
  listLoanTotals,
} from '../repositories/loans-repository';
import type { SortCursor } from '../repositories/entry-sort-sql';
import type { FilteredPage } from '../repositories/filtered-entries';
import type { LoanWithAmounts } from '../repositories/loan-totals-sql';
import type { LoanRows } from '../repositories/loan-rows-read';
import { readTaxedLoanRows } from '../repositories/loan-save-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { useEntryPages } from './use-entry-pages';

/**
 * One Loan read; `fresh` re-reads on every mount, for the lists, which the Plan and manage pages show
 * at once. A key that others read too is switched off with `enabled`, never with `skipToken`: that one
 * would take the place of their function, and their next read would fail.
 */
export function useLoanRead<T>(
  queryKey: QueryKey,
  read: ((client: ReadClient) => Promise<T>) | typeof skipToken,
  fresh = false,
  enabled = true,
): UseQueryResult<T> {
  const { client } = useDatabase();
  const queryFn = read === skipToken ? skipToken : () => read(client);
  return useQuery({
    queryKey,
    queryFn,
    ...(fresh ? { staleTime: 0 } : {}),
    ...(enabled ? {} : { enabled }),
  });
}

/** The financed starts (ADR 0056); under the Loans key, which every Entry and Loan write reads again. */
export const useFinancedStartIds = (): UseQueryResult<ReadonlySet<EntryId>> =>
  useLoanRead([...queryKeys.loans, null, 'financed-starts'], listFinancedStartIds, true);

/** The open Loans in the Book scope, in Plan order, with their amounts. Off while `enabled` is false. */
export const useLoans = (scope: BookScope, enabled = true): UseQueryResult<LoanWithAmounts[]> =>
  useLoanRead(queryKeys.loanList(scope), (client) => listLoans(client, scope), true, enabled);

/** Only the archived Loans in the Book scope. Off while `enabled` is false. */
export const useArchivedLoans = (
  scope: BookScope,
  enabled = true,
): UseQueryResult<LoanWithAmounts[]> =>
  useLoanRead(
    queryKeys.loanArchivedList(scope),
    (client) => listArchivedLoans(client, scope),
    true,
    enabled,
  );

/** Lent and Borrowed per currency in the Book scope (the totals card); `asOf` reads what was owed on that day. */
export const useLoanTotals = (
  scope: BookScope,
  asOf: CivilDate | null = null,
): UseQueryResult<LoanCurrencyTotals[]> =>
  useLoanRead(queryKeys.loanTotals(scope, asOf), (client) => listLoanTotals(client, scope, asOf));

/** One Loan; `null` data means it is gone. Off while `id` is null (a bad address), as `useGoal`. */
export const useLoan = (id: LoanId | null): UseQueryResult<LoanWithAmounts | null> =>
  useLoanRead(
    id === null ? [...queryKeys.loans, null] : queryKeys.loan(id),
    id === null ? skipToken : (client) => getLoan(client, id),
  );

/** What the Loan editor reads beside the Loan: its Start date and its waiting Installments. */
export interface LoanEditorRows {
  /** The first Principal row's amount, tax, Account and `madeWithLoan`; null when there is none. */
  readonly first: Pick<
    NonNullable<LoanRows['first']>,
    'id' | 'amount' | 'tax' | 'accountId' | 'madeWithLoan'
  > | null;
  /** The date of the first Principal row (earliest date, then creation, then id, as every reader picks it); null when there is none. */
  readonly startOn: CivilDate | null;
  /** See `StoredPlan.moreOn`. */
  readonly moreOn: CivilDate | null;
  /** The waiting Installments, in date order: the rows a save of the plan replaces. */
  readonly waiting: readonly WaitingInstallment[];
}

/** The Loan's Start date and waiting Installments, over `readTaxedLoanRows`. Off while `id` is null. */
export const useLoanEditorRows = (id: LoanId | null): UseQueryResult<LoanEditorRows> =>
  useLoanRead(
    id === null ? [...queryKeys.loans, null, 'editor-rows'] : queryKeys.loanEditorRows(id),
    id === null
      ? skipToken
      : async (client) => {
          const { rows } = await readTaxedLoanRows(client, id);
          const { first, moreOn, waiting } = rows;
          return {
            startOn: first?.occurredOn ?? null,
            moreOn,
            waiting,
            first: first && {
              id: first.id,
              amount: first.amount,
              madeWithLoan: first.madeWithLoan,
              ...(first.tax && { tax: first.tax }),
              ...(first.accountId !== undefined && { accountId: first.accountId }),
            },
          };
        },
    true,
  );

/** The Entries linked to a Loan (payments, forgiveness, more rows, waiting Installments), newest first, a page at a time. */
export function useLoanEntries(
  id: LoanId,
): UseInfiniteQueryResult<InfiniteData<FilteredPage, SortCursor | null>> {
  const { client } = useDatabase();
  return useEntryPages(queryKeys.loanEntries(id), (cursor) =>
    listLoanEntriesPage(client, id, cursor),
  );
}

/** How many Entries are linked to a Loan (the count line); under the Loan's list key, so any Entry or Loan write refreshes it. */
export const useLoanEntryCount = (id: LoanId): UseQueryResult<number> =>
  useLoanRead([...queryKeys.loanEntries(id), 'count'], (client) => loanEntryCount(client, id));
