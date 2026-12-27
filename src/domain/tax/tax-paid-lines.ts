/** What a filed period says was paid to the tax office or came back from it (#706). */
import type { CurrencyCode } from '../money/currency-code';
import { type CurrencyTotal, isTooLarge, type TotalAmount } from '../money/total-amount';
import { type FiledFigures, filedNetTax } from './filed-figures';
import { taxLeft } from './tax-left';

/** The help line in the windows that make a tax payment. */
export const NOT_EXPENSES_TEXT =
  "Penalties, interest and income tax don't belong here. Record them as ordinary expenses.";

export interface TaxMoney {
  readonly format: (currency: CurrencyCode, amount: TotalAmount) => string;
}

/** One currency's sum, as the database reads it. */
export type PaidAmount = Pick<CurrencyTotal, 'currency'> & { readonly paid: TotalAmount };

export const paidText = (paid: string, left: string | null, over: string | null) => {
  if (left !== null) return `Paid ${paid}, ${left} left`;
  return over === null ? `Paid ${paid}` : `Paid ${paid}, ${over} more than owed`;
};

export const receivedText = (received: string, toCome: string | null, over: string | null) => {
  if (toCome !== null) return `Received ${received}, ${toCome} still to come`;
  return over === null
    ? `Received ${received}`
    : `Received ${received}, ${over} more than expected`;
};

/** The net of one currency; null when the filing has no figures or does not hold it. */
function netIn(figures: FiledFigures | null, currency: CurrencyCode): TotalAmount | null {
  const figure = figures?.find((one) => one.currency === currency);
  return figure === undefined ? null : filedNetTax(figure);
}

const opposite = (amount: TotalAmount): TotalAmount => (isTooLarge(amount) ? amount : -amount);

/** One line for what was paid or received in one currency. */
function paidLine(
  net: TotalAmount | null,
  { currency, paid }: PaidAmount,
  money: TaxMoney,
): string {
  const format = (amount: TotalAmount) => money.format(currency, amount);
  const left = net === null ? null : taxLeft(net, paid);
  // A net of zero takes the side of what moved.
  const refund =
    net !== null && !isTooLarge(net) && net !== 0 ? net < 0 : !isTooLarge(paid) && paid < 0;
  const moved = refund ? opposite(paid) : paid;
  // Money that went the other way reads by its own side, with nothing to compare.
  if (!isTooLarge(moved) && moved < 0) {
    return (refund ? paidText : receivedText)(format(-moved), null, null);
  }
  const words = refund ? receivedText : paidText;
  if (left === null || isTooLarge(left)) return words(format(moved), null, null);
  const open = refund ? -left : left;
  if (open > 0) return words(format(moved), format(open), null);
  return words(format(moved), null, open < 0 ? format(-open) : null);
}

export const paidLines = (
  { figures, paid }: { figures: FiledFigures | null; paid: readonly PaidAmount[] },
  money: TaxMoney,
): string[] => paid.map((one) => paidLine(netIn(figures, one.currency), one, money));
