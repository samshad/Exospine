import { periodFromParam } from '@/components/domain/period/period-param';
import { taxReportSearch } from '@/components/domain/tax/tax-report-path';
import {
  type Book,
  type BookId,
  type BookScope,
  type CivilDate,
  isTaxBookOffered,
  type Period,
  type TaxBookPick,
  taxBookPick,
} from '@/domain';
import { useCallback, useEffect } from 'react';
import type { Location, NavigateFunction } from 'react-router';

import { taxAddressPeriod } from '../model/tax-report-data';

interface AddressPage {
  readonly location: Location;
  readonly navigate: NavigateFunction;
  readonly search: string;
  readonly readOnly: boolean;
  readonly today: CivilDate;
}

/**
 * The Tax Period and Book kept in the address. A Book the report cannot show reads as the top bar's;
 * every replace of this page goes through `write`, which keeps the navigation state (the hub's tab
 * picks live there). Behind a dialog nothing is written.
 */
export function useTaxReportAddress(
  page: AddressPage,
  books: readonly Book[] | undefined,
  scope: BookScope,
) {
  const { location, navigate, search, readOnly, today } = page;
  const params = new URLSearchParams(search);
  // The Cycle start day is never read: a Cycle is not a period this report takes.
  const period = taxAddressPeriod(periodFromParam(params.get('period'), 1, today));
  const asked = params.get('book');
  let pick: TaxBookPick | null = null;
  if (books !== undefined) {
    pick =
      asked !== null && isTaxBookOffered(asked as BookId, books)
        ? (asked as BookId)
        : taxBookPick(scope, books);
  }
  const write = useCallback(
    (next: Period, book: string | null) => {
      if (readOnly) return;
      void navigate(
        { pathname: location.pathname, search: taxReportSearch(next, book, today) },
        { replace: true, state: location.state as unknown },
      );
    },
    [readOnly, today, navigate, location.pathname, location.state],
  );
  return { period, asked, pick, write };
}

/**
 * The one write the page makes by itself, in place: the opening Tax Period and the Book where the
 * address has no period, and a corrected Book where it names one the report cannot show.
 */
export function useStartWrite(
  address: ReturnType<typeof useTaxReportAddress>,
  opening: Period | null,
): void {
  const { period, asked, pick, write } = address;
  const start = period ?? opening;
  const due = pick !== null && (period === null || asked !== pick);
  useEffect(() => {
    if (due && start !== null) write(start, pick);
  }, [due, start, pick, write]);
}
