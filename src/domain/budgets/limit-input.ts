import { parseAmount, type NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import { err, ok, type Result } from '../result';
import type { LimitMode } from './budget';
import { LIMIT_SHARE_CAP } from './category-limits';
import type { BudgetLimit } from './limit';

export const LIMIT_INVALID_TEXT = 'Enter a valid amount of 0 or more.';
export const LIMIT_PERCENT_CAP_TEXT = 'Percent cannot exceed 1000%.';

export type LimitInputError = typeof LIMIT_INVALID_TEXT | typeof LIMIT_PERCENT_CAP_TEXT;

/** What typed text sets: exactly one of the two is filled, matching the mode. */
export type LimitValue = Pick<BudgetLimit, 'limitAmount' | 'limitShare'>;

const PERCENT_DECIMALS = 2;

/** A share in basis points as percent text without trailing zeros: 2500 is "25%", 2550 is "25.5%". */
export function shareText(share: number, marks: NumberMarks): string {
  const trimmed = (share / 100).toFixed(2).replace(/\.?0+$/, '');
  return `${trimmed.replace('.', marks.decimal)}%`;
}

/**
 * Reads what a person typed into a limit field. Ok(null) means "no limit": blank or 0 removes
 * it. A percent is read as a two-decimal amount in basis points (25.5 is 2550).
 */
export function parseLimitInput(
  text: string,
  mode: LimitMode,
  currency: CurrencyInfo,
  marks?: NumberMarks,
): Result<LimitValue | null, LimitInputError> {
  if (text.trim() === '') return ok(null);
  const info = mode === 'percentage' ? { ...currency, exponent: PERCENT_DECIMALS } : currency;
  const parsed = parseAmount(text, info, marks);
  if (!parsed.ok) return err(LIMIT_INVALID_TEXT);
  if (parsed.value === 0) return ok(null);
  if (mode === 'fixed') return ok({ limitAmount: parsed.value, limitShare: null });
  if (parsed.value > LIMIT_SHARE_CAP) return err(LIMIT_PERCENT_CAP_TEXT);
  return ok({ limitAmount: null, limitShare: parsed.value });
}
