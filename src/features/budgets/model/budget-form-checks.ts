import { type Budget, NO_CURRENCY } from '@/domain';

import type { BudgetForm } from './budget-form';

/** Stands in for the currency until the Main Currency has loaded (ISO 4217 "no currency"); never shown or saved. */
export const UNKNOWN_CURRENCY: Budget['currency'] = NO_CURRENCY;

/** One-time dates has an end by definition; without one it would save as Ongoing (03 §2.5.4 row 5). */
export function endDateMissing(form: BudgetForm): boolean {
  return form.preset === 'one-time' && form.endDate === null;
}
