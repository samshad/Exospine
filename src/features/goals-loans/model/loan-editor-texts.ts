/** Texts the Loan editor model works out from the saved Loan. */
import {
  clampedMinorUnits,
  type CurrencyInfo,
  formatMoneyDisplay,
  type FormattingSettings,
  isTooLarge,
  type LoanSums,
  type RunningSum,
  TOO_LARGE,
} from '@/domain';

import { AMOUNT_BELOW_SETTLED_TEXT, amountAtLeastText } from './loan-messages';

/**
 * The text for an amount under the floor. With money lent or borrowed later, what was paid or
 * forgiven is not the floor, so the text names the floor itself.
 */
export function amountFloorText(
  sums: LoanSums | null | undefined,
  floor: RunningSum,
  info: CurrencyInfo,
  settings: FormattingSettings,
): string | null {
  if (!sums || floor === TOO_LARGE || floor <= 0n) return null;
  const more = !isTooLarge(sums.started) && sums.started > sums.loan.principal;
  if (!more) return AMOUNT_BELOW_SETTLED_TEXT;
  return amountAtLeastText(formatMoneyDisplay(clampedMinorUnits(floor), info, { settings }));
}
