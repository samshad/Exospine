import type { MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';
import { preTaxAmount } from './inclusive-tax';
import type { TaxRate } from './tax-rate';

export type TaxFieldsProblem = 'tax-exceeds-amount' | 'rate-without-amount' | 'amount-without-rate';

/** The tax fields of one Entry. */
export interface TaxFields {
  readonly amount: MinorUnits;
  readonly taxRate: TaxRate | null;
  readonly taxAmount: MinorUnits | null;
  readonly taxIsManual: boolean;
}

/** Tax is no larger than the amount; a rate comes with a tax amount; a tax amount has a rate or was entered by hand. The first problem, in that order, wins. */
export function validateTaxFields(fields: TaxFields): Result<true, TaxFieldsProblem> {
  const { amount, taxRate, taxAmount, taxIsManual } = fields;
  if (taxAmount !== null && !preTaxAmount(amount, taxAmount).ok) return err('tax-exceeds-amount');
  if (taxRate !== null && taxAmount === null) return err('rate-without-amount');
  if (taxAmount !== null && taxRate === null && !taxIsManual) return err('amount-without-rate');
  return ok(true);
}
