import { amountMessage } from '../money/amount-message';
import type { NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import type { EntryTaxProblem } from './entry-tax-figures';
import { taxRateRangeText } from './tax-rate-texts';

/** The texts a tax problem says that live outside `src/domain/`. */
export interface TaxProblemTexts {
  invalid: string;
  exceeds: string;
}

/** The field errors of the tax part: the rate under "Rate %", the rest under the typed tax. */
export function taxProblemErrors(
  problem: EntryTaxProblem,
  currency: CurrencyInfo,
  marks: NumberMarks,
  texts: TaxProblemTexts,
): { taxRate?: string; taxAmount?: string } {
  switch (problem.kind) {
    case 'rate-invalid':
      return { taxRate: taxRateRangeText(marks) };
    case 'tax-invalid':
      return { taxAmount: texts.invalid };
    case 'tax-expression':
      return { taxAmount: amountMessage(problem.code, currency, marks) };
    case 'tax-exceeds-amount':
      return { taxAmount: texts.exceeds };
  }
}
