import {
  type Book,
  type CivilDate,
  EMPTY_FILTER,
  openingTaxPeriod,
  type TaxBookPick,
} from '@/domain';

import { taxReportNarrowing } from './tax-report-narrowing';
import { useBreakdownGroups } from './use-report-history';
import { useTaxFilings } from './use-tax-filings';

interface Input {
  /** Undefined until read: the tax read waits for them, the filings do not. */
  readonly books: readonly Book[] | undefined;
  readonly pick: TaxBookPick | null;
  readonly today: CivilDate;
}

/** The reads behind the opening Tax Period: the tax of all time and every filing. */
export function useTaxOpeningReads({ books, pick, today }: Input) {
  const withTax = taxReportNarrowing('business', books ?? [], 'taxed');
  const taxed = useBreakdownGroups(EMPTY_FILTER, withTax, books !== undefined);
  const filings = useTaxFilings();
  const isCurrent = [taxed, filings].every((read) => read.isSuccess && !read.isFetching);
  // It stays while a read runs again; `isCurrent` says whether it may be stale.
  const opening =
    books === undefined || pick === null || taxed.data === undefined || filings.data === undefined
      ? null
      : openingTaxPeriod({ filings: filings.data, taxed: taxed.data, pick, books, today });
  return {
    /** For a load state. */
    reads: [taxed, filings] as const,
    filings: filings.data,
    taxed: taxed.data,
    opening,
    isCurrent,
  };
}
