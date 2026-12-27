import { useBooks } from '@/db';
import { useArchivedLoans, useLoans, useReorderLoans } from '@/db/loans';
import type { BookScope, LoanId } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import {
  type ManageLoanItem,
  manageLoanItem,
  type ManageLoanSource,
  manageLoanSource,
  type ManageLoansPageData,
} from '../model/manage-loans';
import { useManageList } from './use-manage-list';

/** Container for Manage loans: the shared Manage list over the Book scope's open and archived Loans. */
export function useManageLoans(scope: BookScope): ManageLoansPageData {
  const loans = useLoans(scope);
  const archivedLoans = useArchivedLoans(scope);
  const reorder = useReorderLoans();
  const open = useMemo(() => loans.data?.map(manageLoanSource), [loans.data]);
  const archived = useMemo(() => archivedLoans.data?.map(manageLoanSource), [archivedLoans.data]);
  return useManageList<LoanId, ManageLoanSource, ManageLoanItem>({
    open,
    archived,
    state: loadState([loans, archivedLoans]),
    toItem: manageLoanItem,
    write: (order, options) => {
      reorder.mutate(
        { current: order.current.map((source) => source.loan), orderedIds: order.orderedIds },
        options,
      );
    },
  });
}

/** The Books the Loan rows name, for their Book pill. */
export function useManageLoanBooks() {
  return useBooks().data ?? [];
}
