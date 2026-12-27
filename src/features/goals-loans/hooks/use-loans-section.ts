import { useBooks } from '@/db';
import { useArchivedLoans, useLoans } from '@/db/loans';
import type { BookScope } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { loanCard, type LoansSectionPage, pinnedOpenLoans } from '../model/loan-card';
import { loansPresence } from '../model/loans-list';
import { useFaultyLoanIds } from './use-faulty-loan-ids';

/** Container for the Plan Loans section: the pinned Loans of the Book scope that are not settled, as cards. */
export function useLoansSection(scope: BookScope): LoansSectionPage {
  const loans = useLoans(scope);
  const archived = useArchivedLoans(scope);
  const books = useBooks();
  const faulty = useFaultyLoanIds();
  const presence = loansPresence(loans.data, archived.data);
  const cards = useMemo(
    () =>
      loans.data === undefined || archived.data === undefined
        ? null
        : pinnedOpenLoans(loans.data).map((item) => loanCard(item)),
    [loans.data, archived.data],
  );
  return {
    ...loadState([loans, archived, books]),
    cards,
    faulty,
    books: books.data ?? [],
    hasLoans: presence === 'some' || presence === 'only-archived',
  };
}
