/** The filed periods an expense may be made a payment of, and the one ticked beforehand (#706). */
import { HOME_BOOK_ID } from '../books/book';
import type { Entry } from '../entries/entry';
import type { CurrencyCode } from '../money/currency-code';
import { isTooLarge, type TotalAmount } from '../money/total-amount';
import { type FiledFigures, filedNetTax } from './filed-figures';
import { filingCoversBook, type TaxFiling, type TaxFilingId } from './tax-filing';
import { taxLeft } from './tax-left';

export interface TaxPaymentPeriod {
  readonly filing: TaxFiling;
  /** Null: its figures are not known. */
  readonly figures: FiledFigures | null;
  readonly paid: readonly { readonly currency: CurrencyCode; readonly paid: TotalAmount }[];
}

export interface TaxPaymentPeriods {
  /** Newest first. */
  readonly periods: readonly TaxPaymentPeriod[];
  /** The one period that clearly fits; null when none or several do. */
  readonly ticked: TaxFilingId | null;
}

const hasTaxToPay = ({ figures }: TaxPaymentPeriod): boolean =>
  figures === null ||
  figures.some((figure) => {
    const net = filedNetTax(figure);
    return isTooLarge(net) || net > 0;
  });

/**
 * Whether the expense fits what is still to pay of a period that ended before it. A business Book's
 * expense fits only a period that covers its Book; tax is often paid from Home, so there any fits.
 */
function fits({ filing, figures, paid }: TaxPaymentPeriod, entry: Entry): boolean {
  const figure = figures?.find((one) => one.currency === entry.currency);
  if (figure === undefined || filing.periodEnd >= entry.occurredOn) return false;
  if (entry.bookId !== HOME_BOOK_ID && !filingCoversBook(filing, entry.bookId)) return false;
  const done = paid.find((one) => one.currency === entry.currency)?.paid ?? 0;
  const left = taxLeft(filedNetTax(figure), done);
  return !isTooLarge(left) && entry.amount <= left;
}

export function taxPaymentPeriods({
  entry,
  filings,
  paid,
  waiting,
}: {
  readonly entry: Entry;
  readonly filings: readonly TaxFiling[];
  readonly paid: Pick<ReadonlyMap<TaxFilingId, TaxPaymentPeriod['paid']>, 'get'>;
  /** Filings with a payment that is not surely settled: what is left of them is not known. */
  readonly waiting: { has: (id: TaxFilingId) => boolean };
}): TaxPaymentPeriods {
  const periods = filings
    .map((filing) => ({ filing, figures: filing.filedFigures, paid: paid.get(filing.id) ?? [] }))
    .filter(hasTaxToPay)
    .sort(
      (a, b) =>
        b.filing.periodEnd.localeCompare(a.filing.periodEnd) ||
        b.filing.periodStart.localeCompare(a.filing.periodStart),
    );
  const fitting = periods.filter((period) => fits(period, entry) && !waiting.has(period.filing.id));
  const [only] = fitting;
  return { periods, ticked: fitting.length === 1 && only ? only.filing.id : null };
}
