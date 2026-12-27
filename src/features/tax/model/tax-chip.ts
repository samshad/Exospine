/** The words of the Tax Chip. The view puts " · " between the Book name and the parts. */
import {
  currenciesText,
  formatPeriodLabel,
  isTooLarge,
  netTaxText,
  netTaxWord,
  periodStatusText,
  type taxPeriodChip,
  type taxPeriodChipTarget,
  type Book,
  type CurrencyCode,
  type Period,
  type CivilDate,
  type TaxBookPick,
  type TotalAmount,
} from '@/domain';

type AmountText = (currency: CurrencyCode, amount: TotalAmount) => string;
type Chip = ReturnType<typeof taxPeriodChip>;
type Target = NonNullable<ReturnType<typeof taxPeriodChipTarget>>;

/** What the chip shows, and the period and Book it opens. */
export interface TaxChipContent {
  readonly bookName: string | null;
  readonly parts: readonly string[];
  readonly period: Period;
  readonly pick: TaxBookPick;
  readonly today: CivilDate;
}

export const TAX_CHIP_LOAD_FAILED_TEXT = 'Could not load your tax status.';
const NOT_FILED_TEXT = 'Not filed';
const SO_FAR_TEXT = 'so far';

/** The net tax, and whether "so far" can follow it: not after a count or a too large amount. */
function netPart(
  net: Chip['net'],
  amountText: AmountText,
): { readonly text: string; readonly takesSoFar: boolean } {
  if (net.kind === 'currencies') return { text: currenciesText(net.count), takesSoFar: false };
  if (net.kind === 'none') return { text: netTaxWord(0), takesSoFar: true };
  const format = (amount: TotalAmount) => amountText(net.currency, amount);
  if (isTooLarge(net.net)) return { text: format(net.net), takesSoFar: false };
  return { text: netTaxText(net.net, format), takesSoFar: true };
}

/** A filed period has no amount; an ended one says first that it is not, or only partly, filed. */
function statusParts({ status, hasEnded, net }: Chip, amountText: AmountText): string[] {
  const statusText = periodStatusText(status);
  if (status === 'filed') return [statusText].filter((part) => part !== null);
  const { text, takesSoFar } = netPart(net, amountText);
  if (hasEnded) return [statusText ?? NOT_FILED_TEXT, text];
  return [takesSoFar ? `${text} ${SO_FAR_TEXT}` : text];
}

export function taxChipTexts({
  target,
  chip,
  books,
  amountText,
}: {
  readonly target: Target;
  readonly chip: Chip;
  readonly books: readonly Book[];
  readonly amountText: AmountText;
}): { readonly bookName: string | null; readonly parts: readonly string[] } {
  return {
    bookName: books.find((book) => book.id === target.bookId)?.name ?? null,
    parts: [formatPeriodLabel(target.period), ...statusParts(chip, amountText)],
  };
}
