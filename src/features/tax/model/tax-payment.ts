/** What a filed period shows about the tax office: what is paid, and what can be recorded (#706). */
import {
  amountLeftToRecord,
  type CurrencyCode,
  type Direction,
  type FiledFigures,
  filedNetTax,
  type Book,
  type BookId,
  type PaidAmount,
  settlementDirections,
  taxBookIds,
  type TaxFiling,
  type TotalAmount,
} from '@/domain';

/** A filed period as the payments see it; `figures` null: its net is not known. */
export interface SettlementFiling {
  readonly filing: TaxFiling;
  readonly figures: FiledFigures | null;
  readonly paid: readonly PaidAmount[];
}

/** The net of one currency; null when the filing has no figures or does not hold it. */
function netIn(figures: FiledFigures | null, currency: CurrencyCode): TotalAmount | null {
  const figure = figures?.find((one) => one.currency === currency);
  return figure === undefined ? null : filedNetTax(figure);
}

function paidIn(paid: readonly PaidAmount[], currency: CurrencyCode): TotalAmount {
  return paid.find((one) => one.currency === currency)?.paid ?? 0;
}

/** The buttons of a filed period, payment first. */
export function recordable({ figures, paid }: SettlementFiling): readonly Direction[] {
  const found = new Set(
    (figures ?? []).flatMap((figure) =>
      settlementDirections(filedNetTax(figure), paidIn(paid, figure.currency)),
    ),
  );
  return (['outflow', 'inflow'] as const).filter((direction) => found.has(direction));
}

/** The amount the window opens with for an Account's currency; null leaves it empty. */
export function prefillAmount(
  { figures, paid }: SettlementFiling,
  currency: CurrencyCode,
  direction: Direction,
) {
  const net = netIn(figures, currency);
  return net === null ? null : amountLeftToRecord(net, paidIn(paid, currency), direction);
}

/**
 * The Books the payment may take: the filing's, or every business Book when it covers them all.
 * When none of these is open, every other open Book, Home too, and `elsewhere` says so.
 */
export function settlementBooks(bookId: BookId | null, books: readonly Book[]) {
  const ids: readonly BookId[] = bookId === null ? taxBookIds('business', books) : [bookId];
  const open = books.filter((book) => !book.isArchived);
  const own = open.filter((book) => ids.includes(book.id));
  return own.length > 0 ? { books: own, elsewhere: false } : { books: open, elsewhere: true };
}
