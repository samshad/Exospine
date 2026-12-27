import { matchesSearch } from '@/components/domain';
import { useBooks, useMainCurrency } from '@/db';
import { useArchivedLoans, useLoans, useLoanTotals } from '@/db/loans';
import { type BookScope, mainCurrencyFirst } from '@/domain';
import { useBackClearsSearch } from '@/shared/hooks/use-back-clears-search';
import { loadState } from '@/shared/lib/load-status';
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { loanCard } from '../model/loan-card';
import {
  type LoanFilter,
  type LoansListData,
  parseLoanFilter,
  shownCards,
  loansPresence,
  totalsLines,
} from '../model/loans-list';
import { useFaultyLoanIds } from './use-faulty-loan-ids';

/** Container for the Loans list: the Book scope's Loans and totals, the `?filter=` and the search. */
export function useLoansList(scope: BookScope): LoansListData {
  const loans = useLoans(scope);
  const archived = useArchivedLoans(scope);
  const totals = useLoanTotals(scope);
  const books = useBooks();
  const main = useMainCurrency();
  const faulty = useFaultyLoanIds();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  useBackClearsSearch(search, () => {
    setSearch('');
  });
  const filter = parseLoanFilter(params.get('filter'));
  const onFilter = useCallback(
    (next: LoanFilter) => {
      setParams(
        (previous) => {
          const query = new URLSearchParams(previous);
          if (next === 'all') query.delete('filter');
          else query.set('filter', next);
          return query;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const cards = useMemo(() => loans.data?.map((item) => loanCard(item)) ?? null, [loans.data]);
  const shown = useMemo(
    () =>
      cards === null ? null : shownCards(cards, filter, (name) => matchesSearch(name, search)),
    [cards, filter, search],
  );
  return {
    ...loadState([loans, archived, totals, books, main]),
    filter,
    onFilter,
    search,
    onSearch: setSearch,
    shown,
    faulty,
    totals:
      totals.data === undefined ? null : totalsLines(mainCurrencyFirst(totals.data, main.data)),
    presence: loansPresence(loans.data, archived.data),
    books: books.data ?? [],
  };
}
