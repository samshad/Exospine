import { formatTaxRate, type NumberMarks, type TaxRate } from '@/domain';

/** The Tax section's texts (03 §2.3.2; #28 stories 49 to 55). The section label is `TAX_WORD`. */
export const NO_RATE_HINT_TEXT = 'Save a rate you use often in Settings > Tax.';
export const NO_TAX_APPLIED_TEXT = 'No tax applied';
export const NO_AMOUNT_TEXT = 'Enter amount to preview the tax';

/** "HST Amount": the word is the rate's label, else "Tax" (also the typed tax field's label). */
export const taxAmountLabel = (word: string): string => `${word} Amount`;

/** "HST Amount $1.40". */
export const taxTotalText = (word: string, tax: string): string => `${taxAmountLabel(word)} ${tax}`;

/** "Pre-HST $10.00 · paid $1.40" ("collected" on Income). */
export const taxPreviewText = (
  word: string,
  preTax: string,
  income: boolean,
  tax: string,
): string => `Pre-${word} ${preTax} · ${income ? 'collected' : 'paid'} ${tax}`;

/** The typed tax (ADR 0039, stories 58 to 64; non-spec text 1). */
export const USE_CALCULATED_TEXT = 'Use calculated';
export const TAX_AMOUNT_CHANGED_TEXT = 'Check the tax. The amount changed.';
export const taxEditText = (word: string): string => `Edit ${word}`;

/** "14% Included", the rate in the person's decimal mark. */
export const taxIncludedText = (rate: TaxRate, marks: NumberMarks): string =>
  `${formatTaxRate(rate, marks)}% Included`;

/** A choice in the Loan form takes away the tax the saved Loan has; the second only beside its amount. */
export const taxRemovedText = (tax: string, amountKept: boolean): string =>
  `The tax of ${tax} will be removed when you save.` +
  (amountKept ? ' The loan amount stays the same.' : '');

/** "includes $150.00 tax": under the start row of a Loan that carries tax. */
export const includesTaxText = (tax: string): string => `includes ${tax} tax`;
