import { amountTextInMarks, type NumberMarks } from '../money/amount-text';
import { validateCustomSeparators } from '../money/formatting-settings';
import { taxRateTextInMarks } from '../tax/tax-rate';

/**
 * Two typed amount bounds with the marks they were typed in; no marks on bounds kept before ADR 0047.
 * A report's typed tax rate shares the marks: in `tax` on its filter, in `rateText` on its tab
 * session. Entries and the ledger have neither.
 */
export interface KeptBounds {
  readonly minAmount: string;
  readonly maxAmount: string;
  readonly tax?: { readonly kind: string; readonly rateText?: string };
  readonly rateText?: string;
  readonly typedMarks?: NumberMarks | undefined;
}

/** Stored marks; anything a person cannot choose as marks reads as missing. */
export function readTypedMarks(raw: unknown): NumberMarks | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { thousands, decimal } = raw as {
    readonly thousands?: unknown;
    readonly decimal?: unknown;
  };
  if (typeof thousands !== 'string' || typeof decimal !== 'string') return undefined;
  const marks = validateCustomSeparators(thousands, decimal);
  return marks.ok ? marks.value : undefined;
}

/** True when a bound, or a report's tax rate, is typed. */
export const hasBound = (bounds: KeptBounds): boolean =>
  [bounds.minAmount, bounds.maxAmount, bounds.tax?.rateText, bounds.rateText].some(
    (text) => text !== undefined && text.trim() !== '',
  );

/**
 * The stamp: bounds whose texts are in the marks of today, as on the screen, get those marks.
 * It never changes a text. Bounds that come out of storage go through `boundsInMarks` instead.
 */
export function stampBounds<T extends KeptBounds>(typed: T, today: NumberMarks): T {
  if (hasBound(typed)) return { ...typed, typedMarks: today };
  const blank: T & { typedMarks?: NumberMarks | undefined } = { ...typed };
  delete blank.typedMarks;
  return blank;
}

/**
 * The reader, only for bounds that come out of storage: the texts in the marks of today, with
 * the same amounts and the same tax rate. Bounds without marks are read with `older`, the marks until the first format
 * change. A newly typed bound never goes through here: it would be read in the wrong marks.
 */
export function boundsInMarks<T extends KeptBounds>(
  kept: T,
  today: NumberMarks,
  older: NumberMarks,
): T {
  const from = kept.typedMarks ?? older;
  if (from.decimal === today.decimal && from.thousands === today.thousands) {
    return stampBounds(kept, today);
  }
  const { tax, rateText } = kept;
  const rate = (text: string) => taxRateTextInMarks(text, from, today);
  return stampBounds(
    {
      ...kept,
      minAmount: amountTextInMarks(kept.minAmount, from, today),
      maxAmount: amountTextInMarks(kept.maxAmount, from, today),
      ...(tax?.rateText !== undefined && { tax: { ...tax, rateText: rate(tax.rateText) } }),
      ...(rateText !== undefined && { rateText: rate(rateText) }),
    },
    today,
  );
}
