import {
  amountMessage,
  type CurrencyInfo,
  evaluateAmountExpression,
  type NumberMarks,
  toSafeNumber,
} from '@/domain';

import { NEGATIVE_TYPED_TEXT } from './account-messages';

export type SignedAmount =
  { readonly ok: true; readonly amount: number } | { readonly ok: false; readonly message: string };

/**
 * Reads a typed balance (zero allowed) and gives it the sign the switch asks for.
 * A typed minus is refused with a pointer to the switch; `emptyText` words an empty field.
 */
export function readSignedAmount(
  text: string,
  info: CurrencyInfo,
  negative: boolean,
  emptyText?: string,
  marks?: NumberMarks,
): SignedAmount {
  const value = evaluateAmountExpression(text, info, marks, { allowZero: true });
  if (!value.ok) {
    if (value.error === 'empty' && emptyText !== undefined) {
      return { ok: false, message: emptyText };
    }
    // With zero allowed, "not above zero" can only mean the amount came out negative.
    const message =
      value.error === 'not-above-zero'
        ? NEGATIVE_TYPED_TEXT
        : amountMessage(value.error, info, marks);
    return { ok: false, message };
  }
  const units = BigInt(value.value.amount);
  return { ok: true, amount: toSafeNumber(negative ? -units : units) };
}
